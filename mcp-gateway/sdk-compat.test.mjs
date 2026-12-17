import test from 'node:test';
import assert from 'node:assert/strict';
import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js';
import {StreamableHTTPServerTransport} from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import {z} from 'zod';
test('installed SDK and Zod interoperate with registered tool schema',async()=>{
 const s=new McpServer({name:'goldy-sdk-compat-test',version:'1.0.0'});
 const c=new Client({name:'goldy-test',version:'1.0.0'});
 s.registerTool('echo',{description:'Synthetic test only',inputSchema:{text:z.string().min(1).max(100)}},async a=>({content:[{type:'text',text:a.text}]}));
 const [ct,st]=InMemoryTransport.createLinkedPair();
 try{await s.connect(st);await c.connect(ct);const list=await c.listTools();assert.equal(list.tools[0].name,'echo');
 const result=await c.callTool({name:'echo',arguments:{text:'金耀测试'}});assert.equal(result.content[0].text,'金耀测试');assert.notEqual(result.isError,true);
 const bad=await c.callTool({name:'echo',arguments:{text:''}});assert.equal(bad.isError,true);
 }finally{await c.close();await s.close()}
});
test('installed streamable HTTP transport initializes',async()=>{const t=new StreamableHTTPServerTransport({sessionIdGenerator:undefined,enableJsonResponse:true});await t.close()});
