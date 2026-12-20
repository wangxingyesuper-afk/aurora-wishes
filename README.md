# Aurora Wishes · 极光星愿

> 把心愿写进星河。一棵会发光、会旋转、会回应你的 3D 粒子圣诞树。

**在线体验：** [https://wangxingyesuper-afk.github.io/aurora-wishes/](https://wangxingyesuper-afk.github.io/aurora-wishes/)

Aurora Wishes 是一个纯前端、零后端的冬日互动小站。它把六万四千颗粒子织成一棵带有螺旋流苏的极光圣诞树，你可以在这里写下专属祝福、上传照片、点亮文字与照片粒子烟花，并生成带二维码的星愿海报送给想念的人。

> 功能灵感来自 [zwxll/galaxy-christmas-tree](https://github.com/zwxll/galaxy-christmas-tree)。本项目是独立设计与实现的原创版本，**没有复制该仓库的源代码或素材**，并在此向原作作者致谢。

## 预览

| 极光青金 · 圣诞树 | 星云相册 · 照片星轨 |
| :---: | :---: |
| ![极光青金主题的粒子圣诞树](media/preview-tree.jpg) | ![上传照片后的星云相册](media/preview-nebula.jpg) |

## 可以玩什么

- **3D 极光粒子树**：六万四千颗手写 GLSL 粒子组成七层锯齿树冠、三条薄荷/香槟金/冰蓝螺旋流苏、树顶星芒、飘雪与环形星盘。开场从地面螺旋生长，自动轻旋，也可以拖拽旋转、滚轮/双指缩放。
- **四套原创配色**：极光青金、蔷薇星云、紫夜星河、琥珀暖冬。切换时粒子、天空、雪花、星芒、界面强调色与相册镶边都会一起过渡。
- **星树 ↔ 星云相册**：散开后粒子会旋成三旋臂星云；上传的照片变成流金圆框的“记忆星球”，轻轻悬浮在星云里。点击圆框可放大查看。
- **写下冬夜心愿**：眉题、主标题、正文、落款、烟花文字都能改；默认祝福与输入全部本地持久化，刷新后仍然在。
- **文字与照片粒子烟花**：点击「点亮烟花」倒计时 3、2、1 后，定制文字先用星火写给夜空看；上传了照片的话，照片会被采样成彩色粒子，在天空中聚成像素烟花。桌面端一次演出最多取四张照片。
- **照片星云**：最多保存 12 张照片。上传时会在浏览器本地压缩到最长边 1280px，并存进 IndexedDB；照片不会上传到任何服务器。
- **专属星愿链接**：把此刻的祝福与主题编码进 URL 的 `#wish=…`，对方打开即还原文字和配色；链接不包含照片。支持复制链接与二维码。
- **星愿海报**：把实时 WebGL 画面、祝福与二维码冲印成 1080 × 1350 的 PNG 海报，可保存或调用系统分享。
- **合成音乐与音效**：不加载任何音频文件。三段可切换曲目全部由 Web Audio 实时合成：公版旋律《Jingle Bells》《Silent Night》的原创八音盒编曲，以及原创的《Aurora Lullaby》。烟花炸响、流光、点击洒星也有程序化音效。
- **响应式与无障碍**：桌面、平板与手机竖屏各有构图；支持键盘快捷键、可见焦点、原生对话框与 `prefers-reduced-motion`。WebGL 2 不可用时会显示说明页。

## 操作

| 操作 | 说明 |
| --- | --- |
| 拖拽 / 单指滑动 | 旋转视角；切换成星云后也可以旋转着看照片环 |
| 滚轮 / 双指捏合 | 远近缩放 |
| 轻点画面空白 | 撒下一小簇星光；在星云里点到照片圆框则打开大图 |
| `T` / `X` | 聚成星树 / 星云相册 |
| `F` | 点亮烟花秀（倒计时期间按 `Esc` 可取消） |
| `E` / `P` / `S` | 写下心愿 / 照片星云 / 分享海报 |
| `M` / `N` | 开启或关闭音乐 / 切换下一首曲目 |
| `Space` | 暂停或继续自动旋转 |
| `R` | 重置视角 |
| `?` | 玩法与完整快捷键 |

右上角的音符、写字、照片与分享按钮，以及底部工具栏都可以直接用鼠标或触屏点击。

## 本地运行

需要 Node.js 20+。

```bash
npm install
npm run dev       # 本地开发：http://127.0.0.1:5173/
npm test          # 纯函数与曲目结构测试
npm run build     # 生产构建，输出到 docs/
npm run preview   # 预览生产构建
```

项目不依赖后端、数据库或第三方运行时脚本。Three.js、字体与二维码库均已打包进 `docs/assets/`，字体和代码全部从仓库自身加载。

### 分享链接与隐私

- 祝福与主题会写进链接的 hash，只做 Base64URL 编码，**不是加密**，请不要把不愿公开的信息写进祝福。
- 照片只存在当前浏览器的 IndexedDB 中；分享链接和海报中的二维码只带文字与主题，不带照片。
- 没有统计脚本、没有登录、没有远程请求；克隆后离线打开也可以用（首次加载需要从 GitHub Pages 取静态文件）。
- 清空浏览器站点数据会同时清除写下的祝福、主题偏好与已保存照片。

## 发布到 GitHub Pages

`main` 分支的 `/docs` 目录已经是构建好的静态站点，仓库启用 Pages 后直接选择 **Deploy from a branch → main → /docs** 即可，访问 `https://<你的用户名>.github.io/aurora-wishes/`。

也可以在本地修改后重新发布（需要拥有仓库 `repo` 权限的 GitHub 令牌）：

```powershell
$env:GITHUB_TOKEN = '你的 GitHub Token'
npm run deploy
```

发布脚本会通过 GitHub API 将源码和 `docs/` 构建产物提交到 `GITHUB_REPO`（默认 `aurora-wishes`），并将 Pages 的来源设置为 `main` 分支的 `/docs`。修改源码后记得先运行 `npm run build`。

## 项目结构

```text
src/
  main.js                 界面、状态、文件上传、分享海报编排
  style.css              设计系统、弹层、响应式布局
  config.js              主题配色、默认祝福、粒子数与文字限制
  core/
    share.js             祝福文本规范化、URL hash 编解码
    storage.js           localStorage 偏好与 IndexedDB 照片
    photos.js            本地压缩与三枚默认祝愿星币
    poster.js            1080×1350 星愿海报合成
    rng.js               可复现随机数与数学工具
  scene/
    Experience.js        渲染器、相机、辉光、轨道控制、星芒、流星
    TreeParticles.js     六万四千粒子几何、GLSL 生长/聚散/换色
    Gallery.js           圆形照片星体、主题镶边、拾取
    Fireworks.js         三维星火、文字 / 照片粒子烟花
    Sky.js               程序化极光穹顶与星空
    Snowfall.js          点雪与六角雪花 Sprite
  audio/Soundscape.js    Web Audio 编曲、环境混响、烟花合成音
docs/                    已构建的 GitHub Pages 静态站点
public/                  favicon、.nojekyll、OG 封面
tests/core.test.mjs      7 组 Node 单元测试
scripts/deploy-github.mjs在线发布脚本
```

## 设计与实现说明

- 粒子几何、着色器、极光天空、照片圆框、海报、图标与全部中文文案均为本项目原创，没有引用参考仓库的源码、贴图或音频。
- Three.js `0.187.0`（MIT）、qrcode（MIT）、Cormorant Garamond 与 Manrope 可变字体（SIL OFL 1.1）作为开源依赖打包。
- 背景音乐只使用公版旋律或本项目原创旋律，通过振荡器、合成噪声与程序生成的脉冲响应实时演奏。
- 本项目代码以 MIT 许可证发布，见 [LICENSE](LICENSE)。

---

愿你所有心愿，都有回响。✦
