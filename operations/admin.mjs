import { createServer } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
const token=process.env.ADMIN_TOKEN;
if(!token || token.length<32) throw new Error('ADMIN_TOKEN must contain at least 32 characters');
const agents=['Administrador','Atención al cliente','Ventas','Logística','Marketing','Finanzas','Seguridad'];
const products=['Santa Hunt','Santa Fetch','Santa Motion'];
const html='<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Santa Mascota | Operaciones</title><style>body{background:#101827;color:#eef4ff;font:16px system-ui;margin:0;padding:24px}main{max-width:900px;margin:auto}h1{color:#40baff}section{background:#1b293d;padding:20px;border-radius:14px;margin:16px 0}small{color:#b9c6d8}li{padding:10px;border-bottom:1px solid #34445a}strong{color:#ffae63}</style><main><h1>Santa Mascota</h1><p>Centro de operaciones · entorno de pruebas</p><section><h2>Catálogo</h2><ul>'+products.map(p=>'<li>'+p+' — pendiente de proveedor</li>').join('')+'</ul></section><section><h2>Agentes</h2><ul>'+agents.map(a=>'<li>'+a+' — <strong>Desactivado</strong></li>').join('')+'</ul></section><section><h2>Estado</h2><p>Base de datos aún no conectada. Sin ventas, pagos ni datos reales.</p></section></main></html>';
export function authorized(header,secret){const a=Buffer.from(header||'');const b=Buffer.from('Bearer '+secret);return a.length===b.length&&timingSafeEqual(a,b)}
const server=createServer((req,res)=>{
res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'");
if(!authorized(req.headers.authorization,token)){res.writeHead(401);return res.end('Unauthorized')}
if(req.method!=='GET'){res.writeHead(405);return res.end()}
if(req.url!=='/'){res.writeHead(404);return res.end()}
res.setHeader('Content-Type','text/html; charset=utf-8');res.end(html);
});
server.listen(Number(process.env.PORT||3000),'127.0.0.1');
