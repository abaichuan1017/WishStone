<p align="center">
  <img src="app/static/brand/wishstone-icon-192.png" width="76" height="76" alt="愿石" />
</p>
<h1 align="center">愿石 WishStone · 2.1</h1>
<p align="center">说出心愿，带走一份专属纪念。</p>
<p align="center"><a href="LICENSE">禁止商业与盈利使用</a></p>

[![观看《把心愿带回家》 · 愿石 WishStone · 28 秒中英双语宣传片](docs/assets/wishstone-film.jpg)](https://github.com/user-attachments/assets/d3aeabe2-d76d-4122-bd24-1465958f1267)

<details>
<summary><strong>在本页播放《把心愿带回家》 · 28 秒 · 1080p</strong></summary>

https://github.com/user-attachments/assets/d3aeabe2-d76d-4122-bd24-1465958f1267

</details>

<p align="center">
  <a href="https://github.com/abaichuan1017/WishStone/releases/download/v2.1.2/WishStone-2.1.2.mp4"><b>下载 30 秒语音演示 · 1080p</b></a>　·　
  <a href="https://github.com/abaichuan1017/WishStone/releases/download/v2.1.2/WishStone-v2.1.2.zip"><b>下载 2.1.2 源码包</b></a>
</p>
<p align="center">
  <a href="docs/workflow.md">工作流与接口</a>　·　
  <a href="examples/venues/liangzhu.json">良渚示例配置</a>　·　
  <a href="docs/raspberry-pi.md">树莓派部署</a>
</p>

WishStone 是一套面向博物馆、寺庙等文化空间的语音祈愿工作流。访客按住按钮说出心愿，松开后，系统将语音转成文字，识别其中的心愿类别，从场馆的纪念品目录里推荐款式。写入完成后，用手机轻触纪念品就能重读那天的心愿。

## 先在电脑体验

使用 Python 3.10 或以上版本。在解压后的项目目录运行以下命令，核心服务只用到标准库。

```bash
python3 app/server.py
```

打开 [本地展厅](http://127.0.0.1:8080)，点 **写下心愿**。无需连接硬件或下载模型。右上角的 **观看短片** 可离线播放[随包视频](app/static/wishstone.mp4)。

> 希望今年顺利毕业，也愿妈妈身体健康，家人平安。

在良渚示例中，这句话会匹配健康、家庭、学业三个类别，推荐 **璧·常安**。用左右箭头或图录换一件，再点 **打开纪念页**，可以将心愿和祝福存为一张图片。

![转写结果、三类心愿和推荐的玉璧](docs/assets/wish-result.png)

<details>
<summary><strong>查看展厅首页与手机心愿笺</strong></summary>

![愿石展厅首页，按住说话或写下心愿](docs/assets/kiosk-desktop.png)

<p align="center"><img src="docs/assets/memory-mobile.png" width="320" alt="手机纪念页和保存心愿笺按钮" /></p>

</details>

28 秒宣传片用文字输入演示选款和保存心愿笺，画面取自实际页面与导出图片，点击和分类动效为后期示意。[30 秒语音演示](app/static/wishstone.mp4)使用合成样音进行本地 SenseVoice 转写，贴纸写入为流程示意。湖景与器物为 AI 生成的概念图。良渚博物馆仅作配置示例，不代表馆方合作或授权。

## 换成自己的场馆

```bash
cp examples/venues/template.json my-venue.json
VENUE_CONFIG=my-venue.json python3 app/server.py
```

编辑 [场馆模板](examples/venues/template.json)，重启服务即可生效。一个文件可配置多个场馆。

| 想改什么 | 配置项 |
| --- | --- |
| 场馆名称、主题和介绍 | `name`、`theme`、`description` |
| 心愿类别、关键词和祝福 | `intent_rules`、`blessings`、`blessing_suffix` |
| 纪念品与适用类别 | `souvenirs` 中的 `sku`、`name`、`intents` 等 |
| 纪念品图片 | 将图片放入 [app/static/objects](app/static/objects/)，在 `artwork` 填文件名。缺图时按 `motif` 使用内置插画 |

分类采用本地关键词规则，支持一句话包含多个心愿。并列或没有命中时，页面提示访客确认款式。匹配逻辑见 [app/domain.py](app/domain.py)。

## 接入语音与实体纪念品

**树莓派 4 · 麦克风 · 按钮 · PCR532 USB 读写器 · NTAG215 NFC 贴纸**

1. 依照[树莓派部署](docs/raspberry-pi.md)安装依赖和 SenseVoice INT8 模型。分别启动转写服务和主服务。

   ```bash
   python3 services/sensevoice_server.py
   # 在另一个终端运行
   ASR_HTTP_URL=http://127.0.0.1:8091/transcribe python3 app/server.py
   ```

2. 在本机或 HTTPS 页面按住说话，松开结束，最长 60 秒。可通过 `ASR_HTTP_URL` 接入其他[转写服务](docs/workflow.md)。转写不可用时可以改用文字。
3. 写入实物前，将 `PUBLIC_BASE_URL` 设为手机可访问的稳定地址。PCR532 通过 USB 连接树莓派。NTAG215 是贴纸内的芯片型号，芯片只写入纪念页链接。
4. 实体按钮由 [pi_station.py](hardware/pi_station.py) 控制，默认使用排名第一的款式。网页可手动选款，复制链接给外部读写器，或在兼容设备上使用 Web NFC。开始登记后款式锁定。

`registered` 表示已登记。浏览器或装置报告回读通过时，状态分别为 `client_verified` 或 `device_verified`。3D 定制目前提供可下载的设计任务，供后续建模使用。

## 运行与验证

默认只监听本机。心愿文字保存在 SQLite，拥有链接的人可以查看纪念页。录音默认只用于当次转写，显式传入 `retain_audio=true` 才保存原声。心愿笺在浏览器本地生成。首次升级旧版数据库会自动备份。

管理接口默认关闭。使用环境变量设置 `ADMIN_TOKEN` 后，可在 [管理页](http://127.0.0.1:8080/admin)查看统计和审核心愿。配置说明见 [.env.example](.env.example)，部署前还需根据场馆要求完善内容审核。

```bash
python3 -m unittest discover -s tests -v
node --test tests/*.test.mjs
```

测试覆盖会话、转写协议、场馆配置、录音控制、心愿笺排版、视频分段读取、数据库迁移和标签读写逻辑。树莓派实机录音、现场识别与实体贴纸读写仍需在目标设备上验证。

## 许可证

本项目采用 [PolyForm Noncommercial License 1.0.0](LICENSE)，免费允许非商业学习、研究与实验。未由该许可证许可的商业或盈利使用须另行取得授权。

该许可证也允许其列明的慈善、教育、公共研究和政府等机构使用，具体范围以许可证原文为准。第三方代码、模型、数据和素材遵循各自许可。

Required Notice: Copyright (c) 2026 abaichuan1017 and WishStone contributors.
