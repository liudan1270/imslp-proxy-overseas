# IMSLP Overseas Proxy 部署指南

这个服务用于解决中国大陆服务器无法通过 Cloudflare bot check 的问题。
它部署在境外（如 Render / Fly.io），专门负责解析 IMSLP 的 15 秒等待页，提取真实下载链接。

## 快速部署到 Render（推荐，免费）

### 1. 创建 Render Web Service

1. 打开 https://dashboard.render.com
2. 点击 **New +** → **Web Service**
3. 选择 **Deploy an existing image from a registry**（最简单）或连接 Git 仓库

如果连接 Git 仓库：
- Root Directory: `imslp-proxy-overseas`
- Build Command: `npm install`
- Start Command: `node server.js`
- Environment: `Node`

### 2. 环境变量

无需额外环境变量。如果需要改端口：
- `PORT` = 3000（Render 会自动分配，通常不需要设置）

### 3. 实例规格

- **Plan**: Free (512 MB RAM)
- **Region**: 选择任何非中国大陆区域，如 Oregon (US West)

注意：Puppeteer 启动 Chromium 需要约 200MB 内存，Free 实例足够单次请求，但并发可能吃紧。

### 4. 测试

部署完成后，访问：
```
https://your-service-name.onrender.com/health
```
应返回 `{"status":"ok"}`。

然后测试解析：
```
https://your-service-name.onrender.com/resolve?id=12345
```
应返回 `{"url":"https://ks.imslp.org/..."}` 或 502（如果 IMSLP 页面结构变了）。

---

## 快速部署到 Fly.io（备选）

```bash
cd imslp-proxy-overseas
fly launch --no-deploy
fly deploy
```

---

## Linquan 后端配置

部署完成后，在 Linquan 后端 `.env` 文件中添加：

```env
IMSLP_OVERSEAS_PROXY_URL=https://your-service-name.onrender.com
```

然后重启 Linquan 后端服务即可。

---

## 工作原理

```
用户点击下载
    │
    ▼
Linquan 后端 /imslp/resolve-download
    │
    ├── 1. 尝试本地 Puppeteer（国内服务器，大概率被 CF 拦截）
    │       └── 失败
    │
    └── 2. 调用境外代理 /resolve?id={fileId}
            └── 境外服务器访问 IMSLP，通过 bot check
            └── 提取真实下载 URL
            └── 返回给 Linquan 后端
    │
    ▼
Linquan 后端通过 /imslp/download 代理文件流给用户
```

---

## 故障排查

| 问题 | 原因 | 解决 |
|---|---|---|
| 境外代理也返回 502 | IMSLP 页面结构变了，#sm_dl_wait 元素找不到 | 检查 IMSLP 页面是否改版，更新 selector |
| Render 启动超时 | Puppeteer 下载 Chromium 慢 | 已预配置，首次启动可能 30-60 秒 |
| Free 实例并发失败 | 内存不足同时启动多个 Chromium | 升级到 Basic 实例（$7/月）或限制并发 |
| 代理 URL 配置错误 | 末尾带 / 或不完整 | 代码已处理尾部 /，但建议配置时不带 / |
