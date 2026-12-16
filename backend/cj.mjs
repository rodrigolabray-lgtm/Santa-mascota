import { setTimeout as sleep } from 'node:timers/promises'

const base = 'https://developers.cjdropshipping.com/api2.0/v1/'
const references = [
  {name: 'Santa Hunt', pid: '2501140943531600800', sku: 'CJYD227060902BY', color: 'White'},
  {name: 'Santa Fetch'},
  {name: 'Santa Motion', pid: '1746705645098774528', sku: 'CJMY194834801AZ', color: 'Blue'}
]

function check(value) {
  if (!value) throw new Error('Respuesta inválida de CJ')
}

function money(value) {
  check(/^\d+(\.\d+)?$/.test(String(value)) && Number.isFinite(Number(value)))
  return Number(value)
}

export async function inspectCatalog(apiKey, request = fetch, pause = sleep, catalog = references) {
  if (!apiKey?.trim()) throw new Error('Falta el secreto CJ_API_KEY')
  let token
  async function call(path, query = {}, body) {
    const url = new URL(path, base)
    url.search = new URLSearchParams(query)
    const headers = { Accept: 'application/json' }
    if (token) {
      await pause(1100)
      headers['CJ-Access-Token'] = token
    }
    if (body) headers['Content-Type'] = 'application/json'
    const response = await request(url, {
      method: body ? 'POST' : 'GET', headers, body: JSON.stringify(body),
      redirect: 'error', signal: AbortSignal.timeout(15000)
    })
    const result = await response.json()
    if (!response.ok || result?.code !== 200 || result.result !== true) {
      const code = Number.isInteger(result?.code) ? result.code : '?'
      throw new Error(`CJ ${path} HTTP ${response.status} código ${code}`)
    }
    return result.data
  }

  const auth = await call('authentication/getAccessToken', {}, {apiKey})
  token = auth?.accessToken
  check(typeof token === 'string' && token.trim())

  const results = []
  for (const {name, pid, sku, color} of catalog) {
    const samples = []
    const group = {name, samples}
    results.push(group)
    if (!pid) {
      group.status = 'pending_match'
      continue
    }
    const variants = await call('product/variant/query', {pid})
    check(Array.isArray(variants))
    const variant = variants.find(v => v.pid === pid && v.variantSku === sku && v.variantKey === color)
    if (!variant) {
      group.status = 'variant_missing'
      continue
    }
    const {vid, variantSku, variantSellPrice} = variant
    check(vid && variantSku)
    const priceUSD = money(variantSellPrice)
    const stock = await call('product/stock/queryByVid', {vid})
    check(Array.isArray(stock))
    const warehouses = stock.filter(row => row.countryCode === 'CN')
    let units = null
    if (warehouses.length) {
      units = 0
      for (const row of warehouses) {
        check(row.vid === vid && Number.isSafeInteger(row.totalInventoryNum) && row.totalInventoryNum >= 0)
        units += row.totalInventoryNum
      }
    }
    const shipping = []
    if (units > 0) {
      const rates = await call('logistic/freightCalculate', {}, {
        startCountryCode: 'CN', endCountryCode: 'CL', products: [{vid, quantity: 1}]
      })
      check(Array.isArray(rates))
      for (const rate of rates) {
        check(rate.logisticName)
        shipping.push({carrier: rate.logisticName, days: rate.logisticAging, costUSD: money(rate.logisticPrice)})
      }
    }
    samples.push({name, color, pid, vid, variantSku, priceUSD, unitsCN: units, shipping})
  }
  return {checkedAt: new Date().toISOString(), results}
}
