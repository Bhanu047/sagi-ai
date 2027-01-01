// Tiny real MCP server used only by the live helper test. Speaks newline JSON-RPC on stdin/stdout.
// With MCP_CHILD=1 it also starts a child process, so the test can check the whole group stops.
import { spawn } from 'node:child_process';
const child = process.env.MCP_CHILD === '1' ? spawn(process.execPath, ['-e', 'setInterval(()=>{}, 1000)'], { stdio: 'ignore' }) : null;
let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', chunk => {
  buf += chunk;
  let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
    if (!line) continue;
    let m; try { m = JSON.parse(line); } catch { continue; }
    if (m.id === undefined) continue; // notification
    let result;
    if (m.method === 'initialize') result = { protocolVersion: '2025-03-26', capabilities: { tools: {} }, serverInfo: { name: 'fixture', version: '1.0' } };
    else if (m.method === 'tools/list') result = { tools: [{ name: 'echo', description: 'Echo text back', inputSchema: { type: 'object', properties: { text: { type: 'string', description: 'Text to echo' } }, required: ['text'] } }] };
    else if (m.method === 'tools/call') {
      const a = (m.params && m.params.arguments) || {};
      const text = 'Echo: ' + String(a.text ?? '') + ' pid=' + process.pid + (child ? ' child=' + child.pid : '');
      result = { content: [{ type: 'text', text }], isError: false };
    }
    else result = {};
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: m.id, result }) + '\n');
  }
});
process.stdin.on('end', () => { try { child?.kill(); } catch { } process.exit(0); });
setTimeout(() => { try { child?.kill(); } catch { } process.exit(0); }, 300000).unref?.();
