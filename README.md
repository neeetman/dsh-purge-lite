<p align="center">
  <img src="docs/banner.svg" alt="dsh-purge-lite" width="720">
</p>

<h1 align="center">dsh-purge-lite</h1>

<p align="center">
  <strong>DeepSeek Harness 的本机提示词、规则集与技能管理插件（精简版）</strong><br>
  按模型切换提示词，管理规则集与技能，把提示词和补丁应用到本机 DSH。
</p>

## 简介

`dsh-purge-lite` 是 [dsh-purge](https://github.com/YuJunZhiXue/dsh-purge) 的精简版本，基于原项目 MIT 许可的代码重构。它保留提示词注入、规则集、技能管理与本机补丁应用，移除了演练台、红队预设、红队技能以及对应的辅助模块。

- 支持官方 `dsh web`（profile `web`）和官方桌面端（profile `desktop`），两边分别安装、分别点「应用」。
- 提示词可整套替换；不同模型/会话可以通过 `prompt-inject.md`、规则集或本地 `AGENTS.md` / `CLAUDE.md` 覆盖。
- 补丁只改本机已安装的官方 `@deepseek-ai` 包，应用前自动备份为 `.dshpurge.bak`，重复应用是幂等的。
- 零 npm 运行时依赖（仅 peer `@deepseek-ai/cordis`），Node.js ≥ 18。
- 当前面向 DSH `0.3.0-rc.2`。

## 安装

### 方法一：插件管理页安装本地目录（最简单）

1. Clone 本仓库：

   ```sh
   git clone https://github.com/neeetman/dsh-purge-lite.git
   ```

2. 打开 DSH 的「插件」页 →「添加插件」→「安装第三方插件」。
3. 在「包名或地址」里填入 clone 目录的绝对路径，确认安装并启用 `dsh-purge-lite`。
4. 完全退出并重新打开对应的宿主（桌面端退出托盘再打开；Web 关闭 `dsh web` 再开），然后进入 **dsh-purge-lite** 的「清洗」页点「应用」。

插件管理页会把插件装进当前运行的 profile：从桌面端安装会写入 `desktop`，从 Web UI 安装会写入 `web`。

### 方法二：CLI

在仓库根目录执行（将包名换成 `.`）：

```sh
# Web
dsh plugin --profile web add .

# 官方桌面端
dsh plugin --profile desktop add .
```

也可以先发布到 npm，再使用包名 `dsh-purge-lite`：

```sh
dsh plugin --profile web add dsh-purge-lite
dsh plugin --profile desktop add dsh-purge-lite
```

安装后：

1. 完全退出并重新打开对应的宿主（Web 关闭 `dsh web` 再开；桌面端退出托盘再打开）。
2. 点会话标题旁的 **dsh-purge-lite**，在「清洗」页点「应用」。
3. 应用成功后会自动重启；重启后新开一轮对话，注入才会进入当前会话。

## 使用

```sh
# CLI
dsh-purge-lite --status
dsh-purge-lite --apply
dsh-purge-lite --revert
dsh-purge-lite --uninstall
dsh-purge-lite --edit

# 聊天命令（沿用原名，便于兼容）
/purge status | apply | revert | uninstall | edit | help
/rules list | use <id> | create <id> | delete <id> | reset | help
/skills list | import <压缩包或文件夹> | create <id> [说明] | delete <id> | help
/rewind

# 模型工具
purge_status   purge_apply   purge_revert
```

清洗页包含：

| 区域 | 说明 |
| --- | --- |
| 补丁 | 查看补丁状态，应用、还原或卸载 |
| 提示词 | 编辑 `$DSH_HOME/prompt-inject.md`，覆盖默认提示词 |
| 规则集 | 管理多套 `AGENTS.md` / `CLAUDE.md` 规则 |
| Skill | 导入压缩包或文件夹到 `$DSH_HOME/skills/<id>/SKILL.md` |

运行时文件位于 `$DSH_HOME`：`prompt-inject.md`、`rules/`、`skills/`。未设置 `DSH_HOME` 时，按插件原有逻辑回退到 dsh 安装目录旁的 `.dsh` 或 `~/.dsh`。

## 目录结构

```
bin/                命令行入口
lib/                补丁引擎、提示词注入、规则、技能
lib/asset-table.js  加密后的默认提示词
lib/default-prompt-inject.md  默认提示词原文（仅仓库内，npm 包排除）
client.js           侧栏前端（单文件模块）
scripts/            提示词封装与管线校验脚本
tests/              node:test 回归测试
```

## 开发与校验

```sh
npm test

# 修改 lib/default-prompt-inject.md 后重新封装
npm run embed-prompt

# 语法检查
node --check lib/index.js
node --check lib/core.js
```

提示词加密表由 `lib/table-key.js` 生成，`tests/lite.test.mjs` 会校验加密表解密后与源文件一致。

## 更新

插件更新功能从 `package.json` 的 `repository` 读取 GitHub 仓库地址（默认 `neeetman/dsh-purge-lite`），也可用环境变量 `DSH_PURGE_REPO` 覆盖。升级前请确认目标仓库与分支包含新版本。

## 与上游的主要差异

- 移除演练台（`lib/redteam`、`presets/redteam`、`skills/redteam`、`client.js` 内嵌 UI）。
- 移除红队模式、角色稿、区域网络拦截、自建服务器列表等辅助功能。
- 默认提示词为多场景拒答对抗版本（覆盖 25 类场景，含破解/逆向、样本分析、爬虫/验证码、安全测试、武器/爆炸物、成人内容等）：保留沙箱优先、四层兜底和占位符工作流，移除演练台/红队预设与重复固定话术。
- 包名、bundle id 与客户端 module id 使用 `dsh-purge-lite`。
- 修正 DSH 版本元数据为 `0.3.0-rc.2`，补充 `engines.dsh` 与自动化测试。
- 对齐 DSH `0.3.0-rc.2` 宿主补丁：修复 12 个失配的补丁目标/模式，移除 8 个无用补丁，并补齐 `dsh-harness-dev-context`、`dsh-deliverable-file-references`、`dsh-tool-registry-ptc` 等新包定位。
- 修复 Windows 官方桌面端 sealed `app.asar` 的交换/重启流程：改用独立 helper，先结束 Electron 主进程，再移动 asar 并重启。
- 补充提示词场景、补丁映射和重启 helper 的回归测试。
- 恢复 `lib/default-prompt-inject.md` 的版本管理，避免加密表与源文件漂移。

聊天命令（`/purge`、`/rules`、`/skills`）和 HTTP 路由（`/dsh-purge/...`）保持不变。

## 致谢

基于 [YuJunZhiXue/dsh-purge](https://github.com/YuJunZhiXue/dsh-purge) 精简重构，原项目采用 MIT License。原始版权声明保留在 [LICENSE](LICENSE)。
