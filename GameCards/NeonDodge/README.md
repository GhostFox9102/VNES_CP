霓虹避弹（Neon Dodge）示范卡带与扩展包
本目录存放 VNES_CP 的首个标准成品卡带与 DLC 扩展包示例：


* neondodge.card（基础卡带，约 2.6 KB）：支持单独运行，包含经典直线弹幕、CRT 扫描线滤镜、程序化合成音效及本地最高分存档。
* neondodge_dlc_missiles.extracard（异变飞弹 DLC 扩展包，约 0.56 KB）：挂载后通过 Overlay VFS 注入 assets/dlc_missiles.json，自动解锁两类全新飞弹：
   1. 反弹飞弹（青色 #22d3ee）：撞击屏幕四壁后会反弹（最多 2 次），并触发方波跳弹音效。
   2. 分裂飞弹（品红 #ec4899）：撞击屏幕墙壁后会炸裂成 4 个高速小弹幕 朝场内散射。
试玩方式
* 只玩原版：将 neondodge.card 拖入 index.html 或 VNESR_PC。
* 开启 DLC：同时选中 neondodge.card 和 neondodge_dlc_missiles.extracard 一起拖入播放器（或在原版运行中直接拖入 .extracard 热挂载）。