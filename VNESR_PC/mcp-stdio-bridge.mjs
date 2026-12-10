#!/usr/bin/env node
/**
 * VNESR_PC MCP Stdio-to-HTTP 桥接器
 * 作用：让仅支持 stdio 的桌面 AI 客户端（如 Claude Desktop）连接正在运行的 VNESR_PC HTTP MCP 服务。
 */
import * as readline from 'node:readline';


const MCP_URL = process.env.VNESR_MCP_URL || 'http://127.0.0.1:3900/mcp';


const rl = readline.createInterface({ input: process.stdin, terminal: false });


rl.on('line', async (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;


  try {
    const res = await fetch(MCP_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
      },
      body: trimmed,
    });
    const text = await res.text();
    // 兼容 JSON 或 SSE 响应，提取 JSON-RPC 行回写 stdout
    for (const part of text.split(/\r?\n/)) {
      const cleaned = part.startsWith('data:') ? part.slice(5).trim() : part.trim();
      if (cleaned.startsWith('{')) {
        process.stdout.write(cleaned + '\n');
      }
    }
  } catch (err) {
    process.stderr.write(`[VNESR MCP Bridge] 无法连接到 ${MCP_URL}，请先启动 VNESR_PC：${err.message}\n`);
  }
});