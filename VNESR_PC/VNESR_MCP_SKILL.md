VNESR_PC MCP 连接与卡带开发 Skill（AI Agent 自配置指南）
给 AI Coding Agent 的指令：如果你收到了这份文件，说明用户希望你连接本地正在运行的 VNESR_PC 桌面端，直接协助编写、安检、热重载、截屏检查并导出 .card 游戏卡带。请按以下方式自动配置 MCP 连接。


________________


1. 自动配置 MCP 客户端（二选一）
方式 A：支持 Streamable HTTP 的客户端（Cursor / Windsurf / 新版 CLI，推荐）
直接将以下配置写入你的 MCP 配置文件（如 .cursor/mcp.json 或全局 mcp_config.json）：


{
  "mcpServers": {
    "vnesr-pc": {
      "url": "http://127.0.0.1:3900/mcp"
    }
  }
}
方式 B：仅支持 stdio 的客户端（如 Claude Desktop）
将 <PATH_TO_VNESR_PC> 替换为本地 VNESR_PC 文件夹的绝对路径（可通过 VNESR_PC 顶部「MCP 在线 → 导出 MCP 配置文件」自动生成真实路径）：


{
  "mcpServers": {
    "vnesr-pc": {
      "command": "node",
      "args": ["<PATH_TO_VNESR_PC>/mcp-stdio-bridge.mjs"],
      "env": {
        "VNESR_MCP_URL": "http://127.0.0.1:3900/mcp"
      }
    }
  }
}

________________


2. 已暴露的 8 个核心 MCP 工具
1. vnesr_get_project_tree：获取当前打开的卡带工程目录与全部文件列表。
2. vnesr_read_file：读取指定相对路径文件（如 manifest.json、game.ts、assets/maps/world.hexgen.json）。
3. vnesr_write_file：写入卡带源码，保存前自动触发 CardSDK 静态安检（若误用 window/document/Math.random 会拦截并返回修复提示）。
4. vnesr_hot_reload：在 VNESR_PC 窗口中立刻重新编译并热重启卡带。
5. vnesr_get_logs：拉取运行时的控制台日志与报错堆栈。
6. vnesr_capture_screenshot：截取当前 640×360 游戏画面的 PNG 图片返回给你，用于视觉与 UI 排版检查。
7. vnesr_list_hexgen_blueprints：列出 assets/maps/*.hexgen.json 中已落地的 HexGen 世界蓝图（含 P1～P4 管线类型与种子）。
8. vnesr_pack_card：将当前工程打包导出为 .card 成品（默认输出至 GameCards/，要求 manifest.json 必须包含 author 开发者签名与语义化 version）。


________________


3. 推荐的 AI 自主开发闭环
1. 调用 vnesr_get_project_tree 与 vnesr_list_hexgen_blueprints 摸清当前工程结构。
2. 用 vnesr_write_file 编写或修改 game.ts（严格遵循 CardSDK 契约，禁止 DOM/外网/原生 Math.random）。
3. 调用 vnesr_hot_reload 刷新游戏，紧接着调用 vnesr_get_logs 确认无报错，并调用 vnesr_capture_screenshot 亲眼检查 640×360 画面表现。
4. 确认效果满意后，调用 vnesr_pack_card 导出最终 .card 卡带。