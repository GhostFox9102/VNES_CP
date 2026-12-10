# Contributing to VNES_CP / 参与贡献

**English** | **[中文](#中文)**

---

## English

Thank you for your interest in improving **VNES_CP**.

### Getting started

- Set up the repository as described in the [README](README.md#english): install the dependencies of the three projects, then build.
- Keep each pull request focused on one change. Follow the style of the surrounding code, and make sure `npm run build` still passes in every project you touched.
- This repository is the open-source edition of VNES_CP. Changes that depend on proprietary or GPL-incompatible SDKs (Steamworks, for example) cannot be merged here.
- If you add, remove or upgrade a dependency, regenerate the notices with `node build/gen_third_party_notices.mjs` and commit the result.
- If you change the release scripts under `build/`, say in the pull request which checks you ran and what they reported.

### Reporting a problem

Open an issue and include what you did, what you expected, what happened instead, the VNES_CP version (shown in the window title), your Windows version, and the relevant lines from the workbench console.

### Contributor License Agreement (CLA)

To ensure that **VNES_CP** can continue to be distributed under both open-source (AGPL-3.0) and commercial licenses (such as our official Steam releases), we require all contributors to agree to the following terms before their contributions are accepted:

By submitting a Pull Request, patch, or any other contribution ("Contribution") to this repository, you certify and agree that:

1. **Original Work:** Your Contribution is your original creation, and you have the legal right to submit it under these terms.
2. **Grant of License:** You retain copyright to your Contribution, and you hereby grant the project maintainer(s) a perpetual, worldwide, non-exclusive, no-charge, royalty-free, irrevocable copyright and patent license to reproduce, prepare derivative works of, publicly display, publicly perform, sublicense (including under proprietary/commercial licenses), and distribute your Contribution and such derivative works.

If you do not agree to these terms, please do not submit Pull Requests to this repository.

---

## 中文

感谢你愿意为 **VNES_CP** 出力。

### 开始之前

- 按 [README](README.md#中文) 把仓库跑起来：三个工程各装一次依赖，再构建。
- 一个 Pull Request 只做一件事。代码风格跟随周围已有的代码，并确认你改动过的工程里 `npm run build` 仍然能通过。
- 本仓库是 VNES_CP 的开源版。依赖专有 SDK 或与 GPL 不兼容的 SDK（例如 Steamworks）的改动不能合入这里。
- 新增、删除或升级依赖之后，运行 `node build/gen_third_party_notices.mjs` 重新生成第三方声明，并一并提交。
- 改动 `build/` 下的发布脚本时，在 Pull Request 里写明你跑了哪些核对、结果如何。

### 报告问题

提 Issue 时请写明：你做了什么、期望看到什么、实际发生了什么、VNES_CP 的版本号（窗口标题栏里有）、Windows 版本，以及工作台控制台里的相关日志。

### 贡献者许可协议（CLA）

（参考译文，如有出入以上面的英文原文为准。）

为了让 **VNES_CP** 能同时以开源（AGPL-3.0）和商业许可（例如官方的 Steam 发行版）两种方式发布，我们要求所有贡献者在贡献被接受前同意以下条款：

向本仓库提交 Pull Request、补丁或任何其他形式的贡献（下称「贡献」），即表示你确认并同意：

1. **原创作品**：你的贡献是你本人的原创，且你有权按这些条款提交它。
2. **许可授予**：你保留对贡献的版权，并在此授予本项目维护者一份永久的、全球范围的、非独占的、免费的、免许可费的、不可撤销的版权与专利许可，允许其复制、制作衍生作品、公开展示、公开表演、再许可（包括以专有或商业许可的形式）并分发你的贡献及上述衍生作品。

如果你不同意这些条款，请不要向本仓库提交 Pull Request。
