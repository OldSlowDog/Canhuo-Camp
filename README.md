# 残火营地 · Canhuo Camp

受《环世界》启发的 3D 俯视殖民地模拟游戏，dk 与 OverWhale 共同开发。

当前版本是手机网页 3D Demo：3 名殖民者自主寻路派工，玩家标记采集、下建造蓝图，
殖民者施工、吃饭、睡觉，营地在昼夜光影中一点点成形。

## 运行

直接用浏览器打开 `index.html` 即可（单文件构建产物，Three.js 已内联）。
横屏优先（915×412 基准布局）。竖屏容器（如 Muse app，无法真正旋转）下游戏自动强制横屏渲染：画面侧躺铺满，把手机向左横过来拿（充电口在右）即正，点选/拖动/双指手势全部按横屏坐标工作。
手机横屏拖动平移、双指缩放、双指扭转旋转视角、点选查看。

## 核心玩法线

标记资源 → 殖民者自主采集 → 资源入账 → 放蓝图 → 施工建成 → 吃饭睡觉过夜

设计原则见 [docs/design.md](docs/design.md)，工程结构见
[docs/architecture.md](docs/architecture.md)。

## 开发

源码是真 ES modules 工程（`src/`，按 core/content/entities/systems/
world/rendering/audio/ui/input/debug 分层），构建回单文件：

```sh
npm run build   # tools/build.mjs：esbuild 打包 + 内联样式/vendor → index.html
npm run check   # 源文件语法检查
```

- 新增建筑/资源：`src/content/definitions.js` 加定义 +
  `src/rendering/EntityRenderer.js` 注册模型工厂。
- 新增音效：`src/content/sfx.js` 加定义 +
  `src/audio/AudioManager.js` 加合成配方。
- `index.html` 是构建产物，不要手改；改完源码重新构建再提交。

游戏在 Muse 的 Space（`3dzhi-min-di-demo`）里试玩，Space 同步本仓库
`index.html` 构建产物；Git 历史记录每一次改动，可回滚、可对比。
