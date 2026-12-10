VNES_CP 内置像素字库配置说明
本项目默认将 Fusion Pixel Font（缝合像素字体，12px 简体中文比例版） 作为全局内置像素字体（注册名为 VNESPixel）。
为什么选 Fusion Pixel Font？
* 开源协议：SIL Open Font License 1.1 (OFL-1.1)，个人与商业项目均可免费分发、嵌入软件。
* 字符集完整：完整覆盖简体中文、繁体中文、英文/拉丁字母、日文、韩文及全角/半角标点符号。
* 尺寸完美匹配：12px 像素网格与 640×360 逻辑分辨率天然整除（360 / 12 = 30 行），使用 12、24、36 等整数倍字号时边缘最锐利。
* 项目地址：TakWolf/fusion-pixel-font
本地安装步骤（只需 1 步）
1. 前往 Fusion Pixel Font Releases 下载最新的 fusion-pixel-font-12px-proportional-woff2 压缩包。
2. 解压后取出 fusion-pixel-12px-proportional-zh_hans.woff2，重命名为 fusion-pixel-12px.woff2，放入当前 assets/fonts/ 目录即可： OrigionalGameCards/assets/fonts/fusion-pixel-12px.woff2
提示：如果 GitHub 直连下载遇到困难或超时，请根据自身所在的网络环境配置对应的代理或镜像加速站点环境后再进行下载。


放好后，index.html 与 VNESR_PC/workbench.html 会自动加载该字体，所有 .card 卡带调用 CardSDK.gfx.drawText(...) 时无需自带字体文件即可默认呈现像素风中英文。