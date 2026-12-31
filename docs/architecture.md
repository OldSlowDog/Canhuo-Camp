# 工程架构

2026-12-31 从单文件（约 4600 行）重构为真 ES modules 工程，行为不变。
产物仍是单文件 `index.html`（构建时内联 Three.js 与全部模块），
手机直接打开可玩，Space 同步同一构建产物。

## 目录

```
src/
├── main.js                  入口：错误兜底 + startGame()
├── styles.css               全部样式（构建时内联）
├── core/
│   ├── Game.js              主循环、生命周期、验证钩子 __campDebug
│   ├── World.js             共享状态单例（world/state/RES/env/WIND、确定性 RNG）
│   ├── EventBus.js          跨系统通知（仅限建成/资源入账/低燃料等）
│   └── TimeSystem.js        昼夜光照调色、时段命名
├── content/
│   ├── definitions.js       ★ 建筑/资源/物品注册表 + 派生查找表
│   └── sfx.js               ★ 音效注册表（优先级/间隔/时长/声部类）
├── entities/
│   ├── Colonist.js          殖民者模型与初始生成
│   └── EntityManager.js     addObject、地图资源散布、初始篝火
├── systems/
│   ├── MovementSystem.js    路径跟随与到达分发
│   ├── JobSystem.js         标记/清除/拆除派工、任务释放
│   ├── NeedSystem.js       殖民者 AI：接活、干活、吃饭、睡觉、需求
│   ├── ResourceSystem.js    资源库存查询（canAfford/costText）
│   ├── ConstructionSystem.js 蓝图放置/取消/建成
│   └── EnvironmentSystem.js 篝火燃料阈值、火焰/光照、氛围动态
├── world/
│   ├── Grid.js              格子坐标换算、点选注册
│   ├── Pathfinder.js        A* 寻路与站位选择
│   ├── Terrain.js           地面/池塘/远山生成
│   └── Building.js          邻居感知原木墙拼接
├── rendering/
│   ├── SceneManager.js      renderer/scene/灯光
│   ├── CameraController.js  镜头（cam 单例、yaw 旋转、指南针）
│   ├── EntityRenderer.js    模型工厂 + MODEL_FACTORIES 注册表、选中环
│   └── Effects.js           纹理/天空/粒子/飘字/基础几何
├── audio/
│   └── AudioManager.js      WebAudio 合成、空间混音、五级优先级抢占
├── ui/
│   ├── HUD.js               资源条/目标/殖民者 chips/toast
│   ├── SelectionPanel.js    详情面板（底部停靠）
│   └── BuildMenu.js         工具栏/建造托盘/黄色预览虚影/连续建造方向
├── input/
│   └── InputController.js   手势：平移/缩放/扭转旋转/点选、快捷键
└── debug/
    └── DebugOverlay.js      调试面板六开关（默认全关）
vendor/three.r186.global.js  Three.js r186 全局构建（勿混进 src）
index.template.html          HTML 模板（样式/vendor/游戏三个内联点）
tools/build.mjs              构建脚本
index.html                   构建产物（勿手改）
```

## 构建

```sh
npm run build     # = node tools/build.mjs
npm run check     # 全部源文件语法检查
```

esbuild 是唯一的构建期依赖（devDependency，版本锁定 0.28.2）；
`node_modules` 不存在时构建脚本自动用 `npx -y esbuild@0.28.2`。
产物零依赖。

## 约定

- **共享状态**收敛到 `core/World.js`；会被整体重赋值的集合
  （`world.jobs` / `world.objects`）挂在 `world` 上，其余稳定集合
  具名导出。镜头状态在 `cam`、建造预览状态在 `build`、
  环境因子在 `env`、地形状态在 `terrain`、音频计数在 `audioState`。
- **EventBus 只做跨系统通知**（`build:finished`、`resource:gained`、
  `campfire:lowFuel`），系统内部直接 import 调用，禁止滥用。
- **初始化顺序**在 `Game.startGame()` 显式固定
  （地形 → 资源散布 → 殖民者），因为确定性 RNG 的调用序列决定地图布局。
- **验证钩子** `window.__campDebug` / `window.__campAudio` 保留，
  无头测试靠它们跑核心循环。

## 新增内容

- **新建筑/资源**：`content/definitions.js` 加一条定义
  （名字/造价/工时/产出/拆除返还/占格）+ `rendering/EntityRenderer.js`
  写模型工厂并注册进 `MODEL_FACTORIES`。建造栏、详情、派工自动认。
  特殊占格/逻辑（如墙的邻居拼接、床的双格）再在对应 system 里加分支。
- **新音效**：`content/sfx.js` 加一条定义（优先级/间隔/时长）+
  `audio/AudioManager.js` 的 `sfx()` 里加合成配方。
- **新系统**：在 `systems/` 建文件，状态进 World、跨系统通知走
  EventBus、每帧更新挂到 `Game.frame()`。
- **新实体**（动物等）：真做时再建 `entities/Animal.js`，不留空壳。
