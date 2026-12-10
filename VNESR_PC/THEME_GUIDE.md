VNESR_PC 主题设计指南（.vnestheme.json 规范）
适用对象：人类设计师 / 想要用 AI 一键生成 VNESR 播放器皮肤的创作者。
使用方式：把本文件发给 AI，并告诉它你想要的风格（例如：“帮我按这个规范写一个红白机经典白红配色的主题文件”），保存为 .vnestheme.json 后，在 VNESR_PC 顶部点击 「主题」 → 「导入主题文件」 即可立即生效。


________________


1. 为什么采用纯 JSON 令牌规范？
为了防止导入第三方主题时出现安全风险，同时让 AI 100% 一次性生成零报错的主题，VNESR 主题文件采用纯声明式 JSON（*.vnestheme.json），仅由元信息与 CSS 颜色令牌组成，无需编写 JS 脚本。


________________


2. 标准主题文件格式（.vnestheme.json）
{
  "name": "Famicom 1983 经典红白",
  "author": "VNES_CP",
  "version": "1.0.0",
  "crtDefault": true,
  "bezelBorder": "#b91c1c",
  "vars": {
    "--bg-root": "#f5f0e6",
    "--bg-panel": "#ebe3d5",
    "--bg-elevated": "#dfd5c3",
    "--border": "#c4b69e",
    "--text-main": "#29201b",
    "--text-muted": "#6e5d50",
    "--accent": "#b91c1c",
    "--green": "#15803d",
    "--rose": "#dc2626"
  }
}
字段说明
字段
	必填
	说明
	name
	是
	主题显示名称（如 Famicom 1983、GameBoy 豆绿）
	author
	否
	作者名称
	version
	否
	语义化版本号
	crtDefault
	否
	切换该主题时是否默认开启 CRT 扫描线滤镜（true / false）
	bezelBorder
	否
	中央 640×360 游戏屏幕外框的边框颜色（十六进制色值）
	vars
	是
	覆盖 VNESR 界面全部色板的 CSS 变量字典
	vars 全部可配置变量清单
* --bg-root：最底层背景与舞台背景色
* --bg-panel：顶部栏、左侧文件树、右侧编辑器与底部控制台底色
* --bg-elevated：按钮、弹窗卡片、输入框底色
* --border：面板分割线与按钮边框色
* --text-main：主文字颜色（需确保与 --bg-panel / --bg-elevated 具有高对比度）
* --text-muted：次要说明文字与日志常规文字颜色
* --accent：品牌 Logo、高亮选中项、主按钮强调色
* --green：MCP 在线指示灯与成功状态色
* --rose：报错提示与危险状态色


________________


3. 直接发给 AI 生成主题的提示词模板
「请严格按照 VNESR_PC/THEME_GUIDE.md 的 .vnestheme.json 规范，为我设计一套**【这里填你想要的风格，例如：黑客帝国荧光绿 / 任天堂 SFC 紫灰 / 赛博霓虹粉蓝】**主题文件。要求文字与背景对比度清晰易读，直接输出完整的 JSON 代码块，不要省略任何 vars 字段。」