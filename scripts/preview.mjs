import {createServer} from 'node:http'
import {createReadStream} from 'node:fs'
import {stat,realpath} from 'node:fs/promises'
import {dirname,extname,resolve,sep} from 'node:path'
import {fileURLToPath} from 'node:url'

const root=await realpath(resolve(dirname(fileURLToPath(import.meta.url)),'../dist')).catch(()=>{
  throw new Error('No built dist directory. Run npm ci and npm run build, or use the static release ZIP.')
})
const port=Number(process.env.PORT||4174)
if(!Number.isInteger(port)||port<1||port>65535)throw new Error('Invalid PORT')
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml','.json':'application/json; charset=utf-8','.md':'text/plain; charset=utf-8','.txt':'text/plain; charset=utf-8','.woff2':'font/woff2','.wasm':'application/wasm','.wav':'audio/wav'}
const app=createServer(async(req,res)=>{
  try{
    if(!['GET','HEAD'].includes(req.method||'')){res.writeHead(405);res.end();return}
    const u=new URL(req.url||'/','http://127.0.0.1')
    const name=decodeURIComponent(u.pathname).replace(/^\/+/, '')||'index.html'
    const target=resolve(root,name)
    if(!target.startsWith(root+sep)){res.writeHead(403);res.end();return}
    const file=await realpath(target)
    if(!file.startsWith(root+sep)){res.writeHead(403);res.end();return}
    const info=await stat(file)
    if(!info.isFile()){res.writeHead(404);res.end();return}
    res.writeHead(200,{'Content-Type':types[extname(file)]||'application/octet-stream','Content-Length':info.size,'X-Content-Type-Options':'nosniff','Cache-Control':'no-cache'})
    if(req.method==='HEAD')res.end()
    else createReadStream(file).on('error',()=>res.destroy()).pipe(res)
  }catch{res.writeHead(404);res.end()}
})
app.on('error',e=>{console.error('Preview failed:',e.message);process.exitCode=1})
app.listen(port,'127.0.0.1',()=>console.log('MuseCanvas → http://127.0.0.1:'+port+' (Ctrl+C to stop)'))
