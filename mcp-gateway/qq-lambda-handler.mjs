// Private AWS Lambda request/response function. Never expose as a Function URL.
import { ImapFlow } from 'imapflow';
import nodemailer from 'nodemailer';
import { simpleParser } from 'mailparser';
import { createQQTransport } from './qq-mail.mjs';

export function handlerFor(transport) {
 return async ({op,grant,input}={})=>{
  try {
   if(op==='verify') {
    await transport.verifyRead(grant);
    await transport.verifySend(grant);
    return {ok:true,value:{verified:true}};
   }
   if(op==='list')return {ok:true,value:await transport.list(grant,input)};
   if(op==='increment')return {ok:true,value:await transport.increment(grant,input)};
   if(op==='changes')return {ok:true,value:await transport.changes(grant,input)};
   if(op==='read')return {ok:true,value:await transport.read(grant,input)};
   if(op==='send')return {ok:true,value:await transport.send(grant,input)};
   return {ok:false,error:'unsupported_operation'};
  } catch(e) { return {ok:false,error:op==='send'?'send_not_confirmed':['qq_auth_failed','qq_timeout','qq_imap_failed','qq_message_missing','qq_message_limit','qq_source_incomplete','qq_mime_failed','qq_cursor_unavailable'].includes(e?.code)?e.code:'qq_operation_failed'}; }
 };
}
export const handler = handlerFor(createQQTransport({ImapFlow,createTransport:o=>nodemailer.createTransport(o),simpleParser,sendEnabled:true}));
