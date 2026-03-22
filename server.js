import express from 'express'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const app = express()
app.use(express.json())
app.use(express.static(path.join(__dirname, 'public')))

// 模拟延迟
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// 模拟数据：思考过程 + 最终回答
const MOCK_RESPONSES = [
  {
    thinking: `用户问的是"什么是流式传输"，我需要解释清楚几个核心概念：
1. 传统 HTTP 请求是等待服务端处理完再一次性返回
2. 流式传输是边处理边发送，客户端边接收边展示
3. 技术实现上常用 SSE 或 WebSocket
让我组织一下语言，用简单易懂的方式回答...`,
    text: `流式传输（Streaming）就是服务端把数据**分批次、持续地**发送给客户端，而不是等全部处理完再一次性返回。

就像看视频时边缓冲边播放，而不是等整个视频下载完才能看。

**技术实现：SSE（Server-Sent Events）**
- 客户端发一个普通 HTTP 请求
- 服务端保持连接不断开，持续往里写数据
- 每条数据格式：\`data: {...}\\n\\n\`
- 客户端用 \`ReadableStream\` 逐块读取`,
  },
  {
    thinking: `用户在问 SSE 和 WebSocket 的区别，这是个很常见的问题。
核心差异：
- SSE 是单向的（服务端 → 客户端），基于 HTTP
- WebSocket 是双向的，需要协议升级
AI 聊天场景用 SSE 就够了，因为用户发消息走普通 POST，AI 回答走 SSE 流
想想怎么简洁地表达这个区别...`,
    text: `SSE 和 WebSocket 的核心区别：

| | SSE | WebSocket |
|--|--|--|
| 方向 | 单向（服务端→客户端）| 双向 |
| 协议 | 普通 HTTP | 需要协议升级 |
| 复杂度 | 简单 | 较复杂 |

**AI 聊天为什么用 SSE？**
用户发消息是一次普通 POST 请求，AI 回答用 SSE 流式返回——单向推送完全够用，没必要用 WebSocket。`,
  },
  {
    thinking: `用户问的是一个通用问题，我用默认模拟数据回答。
思考一下怎么展示这个 demo 的核心原理：
1. 后端用 setInterval 模拟逐字生成
2. 前端用 ReadableStream 读取
3. 通过 SSE 协议连接两端
这样就能完整演示整个链路了...`,
    text: `这是一个模拟流式传输的 Demo，展示了以下完整链路：

**后端（server.js）**
用 \`setInterval\` 模拟 AI 逐字生成，通过 SSE 协议持续推送事件。

**前端（index.html）**
用浏览器原生 \`ReadableStream\` API 逐块读取响应，根据事件类型更新 UI。

**事件类型**
- \`block_start\` → 开始一个新的内容块
- \`thinking_delta\` → 思考过程的文字片段
- \`text_delta\` → 最终回答的文字片段
- \`block_stop\` → 当前块结束
- \`done\` → 整个流结束`,
  },
]

app.post('/api/chat', async (req, res) => {
  const { message } = req.body

  // 设置 SSE 响应头，告诉浏览器这是一个事件流
  res.setHeader('Content-Type', 'text/event-stream')
  res.setHeader('Cache-Control', 'no-cache')
  res.setHeader('Connection', 'keep-alive')

  // SSE 发送函数：格式固定为 "data: <json>\n\n"
  const send = (data) => res.write(`data: ${JSON.stringify(data)}\n\n`)

  // 根据消息内容选择模拟数据
  let mock
  if (message.includes('流式') || message.includes('stream')) {
    mock = MOCK_RESPONSES[0]
  } else if (message.includes('SSE') || message.includes('WebSocket')) {
    mock = MOCK_RESPONSES[1]
  } else {
    mock = MOCK_RESPONSES[2]
  }

  // === 阶段一：发送思考过程 ===
  send({ type: 'block_start', blockType: 'thinking' })
  await sleep(300)

  // 把思考文字拆成单个字符，逐字发送，模拟真实 AI 生成过程
  for (const char of mock.thinking) {
    send({ type: 'thinking_delta', text: char })
    await sleep(18) // 每个字符间隔 18ms
  }

  send({ type: 'block_stop' })
  await sleep(400)

  // === 阶段二：发送最终回答 ===
  send({ type: 'block_start', blockType: 'text' })
  await sleep(200)

  for (const char of mock.text) {
    send({ type: 'text_delta', text: char })
    await sleep(25) // 回答比思考稍慢一点
  }

  send({ type: 'block_stop' })
  await sleep(100)

  // === 阶段三：结束流 ===
  send({ type: 'done' })
  res.end()
})

app.listen(3000, () => {
  console.log('Demo 运行中：http://localhost:3000')
  console.log('试试发送："什么是流式传输" 或 "SSE和WebSocket的区别"')
})
