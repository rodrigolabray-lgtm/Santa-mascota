import { inspectCatalog } from './cj.mjs'

try {
  const report = await inspectCatalog(process.env.CJ_API_KEY)
  console.log(JSON.stringify(report, null, 2))
  if (report.results.some(group => !group.samples.some(s => s.priceUSD > 0 && s.shipping.length))) {
    process.exitCode = 2
  }
} catch (error) {
  const safe = /^(Falta el secreto CJ_API_KEY|Respuesta inválida de CJ|CJ [a-zA-Z0-9/]+ HTTP \d+ código [\d?]+)$/
  console.error(safe.test(error.message) ? error.message : 'No se pudo consultar CJ de forma segura')
  process.exitCode = 1
}
