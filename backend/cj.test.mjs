import test from 'node:test'
import assert from 'node:assert/strict'
import { inspectCatalog } from './cj.mjs'

function simulate(units = 7, price = '12.50', missing = false) {
  const paths = []
  const request = async (url, opts) => {
    assert.equal(url.origin, 'https://developers.cjdropshipping.com')
    assert.equal(opts.redirect, 'error')
    assert.ok(!url.href.includes('private'))
    const path = url.pathname.split('/v1/')[1]
    paths.push(path)
    const body = opts.body && JSON.parse(opts.body)
    if (path === 'authentication/getAccessToken') {
      assert.equal(paths.length, 1)
      assert.deepEqual(body, {apiKey:'private-key'})
      return Response.json({code:200,result:true,data:{accessToken:'private-token'}})
    }
    assert.equal(opts.headers['CJ-Access-Token'], 'private-token')
    assert.equal(opts.method, path === 'logistic/freightCalculate' ? 'POST' : 'GET')
    let data
    switch (path) {
      case 'product/variant/query': {
        const pid = url.searchParams.get('pid')
        const hunt = pid === '2501140943531600800'
        data = [{pid,vid:'wrong',variantSku:'wrong'}]
        if (!missing) data.push({pid,vid:'v',variantSku:hunt?'CJYD227060902BY':'CJMY194834801AZ',
          variantKey:hunt?'White':'Blue',variantSellPrice:price})
        break
      }
      case 'product/stock/queryByVid':
        assert.equal(url.searchParams.get('vid'), 'v')
        data = [{countryCode:'US',totalInventoryNum:99}]
        if (units !== null) data.push({countryCode:'CN',vid:'v',totalInventoryNum:units})
        break
      case 'logistic/freightCalculate':
        assert.deepEqual(body,{startCountryCode:'CN',endCountryCode:'CL',products:[{vid:'v',quantity:1}]})
        data = [{logisticName:'Test',logisticPrice:4.71,logisticAging:'2-5'}]
        break
      default: assert.fail(path)
    }
    return Response.json({code:200,result:true,data})
  }
  return inspectCatalog('private-key',request,async()=>{})
}

test('dos variantes de referencia, precio por variante y envío a Chile', async () => {
  const report = await simulate()
  assert.doesNotMatch(JSON.stringify(report), /private/)
  assert.deepEqual(report.results.map(g=>g.name), ['Santa Hunt','Santa Fetch','Santa Motion'])
  assert.equal(report.results[1].status,'pending_match')
  assert.deepEqual(report.results[1].samples,[])
  for (const {samples:[s]} of [report.results[0],report.results[2]]) {
    assert.equal(s.unitsCN,7)
    assert.equal(s.priceUSD,12.5)
    assert.equal(s.shipping[0].costUSD,4.71)
  }
})
for (const units of [0,null]) {
  test('sin cotización con inventario CN ' + units, async () => {
    const sample = (await simulate(units)).results[0].samples[0]
    assert.equal(sample.unitsCN,units)
    assert.deepEqual(sample.shipping,[])
  })
}
test('rechaza precios desconocidos',()=>assert.rejects(simulate(2,null),/inválida/))
test('falla sin clave',()=>assert.rejects(inspectCatalog(''),/CJ_API_KEY/))
test('no reproduce mensajes sensibles de CJ',async()=>{
  await assert.rejects(inspectCatalog('private',async()=>Response.json({
    code:1600002,result:false,message:'private'
  },{status:401})),{message:'CJ authentication/getAccessToken HTTP 401 código 1600002'})
})

test('no sustituye la variante ausente',async()=>{
  const report = await simulate(1,2,true)
  assert.equal(report.results[0].status,'variant_missing')
  assert.ok(report.results.every(g=>!g.samples.length))
})
