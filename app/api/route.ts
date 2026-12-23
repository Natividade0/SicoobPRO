import { env } from 'cloudflare:workers'
import {getChatGPTUser} from '../chatgpt-auth'
import {handle} from './service.mjs'

export async function POST(req:Request) {
  const identity=await getChatGPTUser()
  const owner=identity?.userId || (process.env.NODE_ENV==='development'?'preview':null)
  if(!owner || !env.DB) return Response.json({error:'Entre na hospedagem privada para continuar.'},{status:403})
  return handle(req,env.DB,owner)
}
