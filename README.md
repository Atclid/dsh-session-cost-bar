# dsh-session-cost-bar · 会话花费条

给 [DeepSeek Harness](https://deepseek-harness.github.io/deepseek-harness/guide/quickstart)（DSH）用的插件：在每条助手回复的底部，显示**这一轮对话花了多少钱**。

```
[复制][👍][👎][分享]  ¥0.080 空闲   [用量 1.2M tok]  23:15
```

鼠标悬停能看到模型、峰/闲、未缓存输入、缓存读、输出和步数。

## 安装

1. 打开 DSH → **设置 → 插件 → 添加插件**
2. 选择这个目录（clone 下来的根目录）
3. 刷新页面

插件是纯前端 + 一个空的 Host half，没有额外依赖，不需要构建。

## 计价

按 DeepSeek 官方价目（元 / 百万 tokens），来源：[模型 & 价格](https://api-docs.deepseek.com/zh-cn/quick_start/pricing/)：

| | flash 空闲 / 高峰 | pro 空闲 / 高峰 |
| --- | --- | --- |
| 输入（缓存命中） | 0.02 / 0.04 | 0.15 / 0.30 |
| 输入（缓存未命中） | 1 / 2 | 4.5 / 9 |
| 输出 | 4 / 8 | 13.5 / 27 |

- 高峰时段 = 北京时间周一至周五 09:00–12:00、14:00–18:00；其余时段（含周末、法定节假日）按空闲价，即高峰价的一半。
- 每一轮按它自己用到的模型、自己的时间分别计价：会话中途从 flash 换成 pro，或者跨过 18:00，都会分开算。
- 价目写在 `client.js` 顶部的 `PRICES` 里，要改直接改常量。

## 已知边界

- 只统计已经加载到浏览器的会话事件：很久没往回翻的旧消息不显示金额。
- 中国法定节假日没有单独识别，节假日里会按高峰价估算（偏高）。
- 免费额度、赠送余额、Search / Fetch 等其他计费项不在统计内。
- 金额是估算，不是账单。

## 目录

```
package.json       清单 + dsh.client（web 平台、立即加载）
cordis.patch.yml   bundle 补丁（插入一行）
index.js           Host half（空实现，渲染全在客户端）
client.js          React 组件 + 计价逻辑 + 槽位注册
locale/*.json      插件中心里的标题/描述
docs/DETAIL.md     插件详情页
icon.svg           图标
```

## 许可

MIT
