# CAD-MCP · Siemens NX 10.0

用 MCP 客户端调用 NX Open 的 run_journal.exe，在独立批处理会话中创建、检查和导出零件。不会接管当前 NX 窗口，未保存的改动不会被读取。

可以对客户端说「用 NX 创建一块 80 × 40 × 10 mm 的板，中心钻直径 12 mm 的通孔，导出 STEP 并核对实体数和面数。」

## 优先使用原生参数化草图

需要后续在 NX 修改的机械零件优先选 `nx10_sketch`。每一步创建一个原生草图，加入几何约束、驱动尺寸，完成草图后再创建关联的拉伸或旋转特征。特征截面使用草图选择规则。可在 NX 部件导航器中双击草图修改轮廓，双击特征修改深度或角度，或在「表达式」中按 `dim_` 查找命名尺寸。保留 PRT 才能编辑这些历史记录。STEP 仅用于交换几何。

更新已注册的服务后，重新连接 nx10 或新建会话以加载工具列表。无需启用自定义日志。

### 安装板示例

把 [plate.json](plate.json) 完整内容传给 `nx10_sketch`。它会创建 200 × 100 × 15 mm 的安装板，四个 Ø10 通孔的孔心距边均为 15 mm。模型历史为基准坐标系、SK_BASE 草图、Base 拉伸、SK_HOLES 草图、Holes 拉伸求差。草图在完成后默认隐藏，仍可编辑。返回的 `result.history` 列出草图状态、特征、圆心坐标、直径和表达式。

| NX 表达式 | 用途 |
|---|---|
| dim_Plate_W、dim_Plate_H | X 方向长度和 Y 方向宽度 |
| dim_Base_End | 基板拉伸终点。示例起点为 0 |
| dim_A1_X、dim_A1_Y | 孔中心到左右边、上下边的距离 |
| dim_A1_D | 同时控制四个孔的直径 |
| dim_A2_X、dim_A3_Y | 由板长或板宽减去相应边距驱动 |
| dim_Holes_End | 比基板拉伸终点多 1 mm，保持贯穿 |

向 `nx10_edit_dimensions` 传入前一步 PRT 的本机绝对路径，在独立任务目录中打开副本，改尺寸、更新并另存结果。以下路径仅作示意。名字不填 `dim_` 前缀。只能改独立数值，公式尺寸请改其上游参数。支持 `nx10_sketch` 和 `nx10_surface` 生成的独立毫米制 PRT。

~~~json
{
  "part":"D:/connect CAD/MountingPlate/Plate_Sketch_200.prt",
  "changes":[
    {"name":"Plate_W","value":220},
    {"name":"Plate_H","value":110},
    {"name":"Base_End","value":18},
    {"name":"A1_D","value":12}
  ],
  "step":true
}
~~~

### 草图建模规则

- `steps` 按顺序执行，第一步 `op=new`，后续 `add` 求和或 `cut` 求差，最终保留一个实体。每步和每个轮廓均指定唯一的 `name`，使用英文字母开头的字母、数字和下划线，最长 18 个字符。
- 可选 `plane` 为 XY（默认）、XZ、YZ，原点统一为绝对原点。局部 U、V 依次对应平面名称的两个坐标方向，正法向分别为 +Z、−Y、+X。
- `type=extrude` 的 `start` 和 `end` 是沿法向相对草图平面的有符号偏移，单位 mm。起点默认 0，终点必须更大。后缀为 `_Start`、`_End`。`type=revolve` 指定过原点的 `axis` 为 U 或 V，可选 `angle` 为 0.01 至 360 度，默认 360，后缀 `_Angle`。
- `profiles` 支持矩形 `{"type":"rectangle","name":"Plate","origin":[0,0],"size":[200,100]}`、整圆 `{"type":"circle","name":"Hole","center":[15,15],"diameter":10}` 和闭合多边形 `{"type":"polygon","name":"Tri","points":[[0,0],[40,0],[10,20]]}`。多边形按顺序直线连接，末尾无需重复起点，各顶点按 1 起始编号标注。共 1 至 32 步，每步最多 24 个轮廓，多边形最多 32 个顶点，合计最多 256 条曲线。
- 矩形起点和圆心的距离后缀为 `_X`、`_Y`，矩形尺寸为 `_W`、`_H`，直径为 `_D`。位于原点的数值起点或圆心固定，不创建位置尺寸。多边形顶点距离如 `Tri_2_X`。负坐标通过初始位置决定方向，尺寸表示距离。
- 矩形、圆和拉伸的尺寸可写数值，或引用之前的长度尺寸，支持一次加减，如 `Plate_W-A1_X`、`Base_End+1`。按原始名称大小写引用。多边形顶点只接受数值。请避免退化、相交或旋转时跨过轴线的轮廓。
- 这套接口创建新的参数化历史。原有自由曲面、鼠标和导入的 STEP 不会自动转换成草图。

## 用草图驱动曲面

需要以后调整截面形状、位置或壁厚时，优先用 `nx10_surface`。每张草图内创建一条三次样条，为控制极点标注驱动尺寸。退出草图后，曲面特征直接引用这些草图。修改草图后由 NX 更新下游特征。查看和编辑历史请打开 PRT。

### 鼠标上壳

把 [mouse-shell.json](mouse-shell.json) 传给 `nx10_surface`。它沿鼠标长度方向创建 9 个偏置基准平面和 9 张 XZ 截面草图，经 `Crown` 通过曲线组、`Shell` 加厚，再用 3 张 XY 草图拉伸求差，切出滚轮槽、按键分缝和让位槽。输出为单个上壳实体，保留隐藏的构造片体。完整的 12 体外观模型仍由 `nx10_mouse` 提供。

在部件导航器双击 `SK_PALM`，修改第 4 个极点的竖向尺寸并完成草图。也可以在「表达式」里搜索下面的名称，或用 `nx10_edit_dimensions` 在副本上批量修改。示例里三个参数一起修改后，NX10 测得上壳总高由约 40.01 mm 变为 42.83 mm。

| NX 表达式 | 原值 → 示例值（mm） | 作用 |
|---|---|---|
| `dim_Palm_4_Y` | 47 → 51 | 掌托第 4 个控制极点的局部竖向距离，对应全局 Z。样条一般不经过内部极点 |
| `dim_Rear_Offset` | −35 → −32 | 后截面所在平面的全局 Y 坐标 |
| `dim_Shell_Wall` | 1.6 → 1.8 | 壁厚 |

~~~json
{
  "part":"D:/connect CAD/ErgoMouse/MouseShell_Sketch.prt",
  "changes":[
    {"name":"Palm_4_Y","value":51},
    {"name":"Rear_Offset","value":-32},
    {"name":"Shell_Wall","value":1.8}
  ],
  "step":true
}
~~~

### 自定义曲面

- `sketches` 接受 2 至 32 张草图。每张提供唯一的 `name`、`plane` 和按顺序排列的 4 至 24 个 `poles`，只支持开放样条。每个极点用局部坐标 `[u,v]` 表示，方向按 XY、XZ 或 YZ 的字母顺序。放样截面请保持相同走向。极点从 1 编号，尺寸后缀为 `_1_X`、`_1_Y` 等，表示距离，初始位置决定方向。位于草图原点的极点固定。
- `offset` 为平面名中缺少的全局坐标，单位 mm。非零时创建带 `_Offset` 尺寸的基准平面。默认 0 使用主基准面。
- `operations` 按顺序执行 1 至 32 个操作。名称和引用大小写须一致。每张草图使用一次，缝合、修剪和加厚后用新名称引用结果。桥接保留原片体。
- `finish` 可选，沿用 `nx10_sketch` 的步骤格式，仅在加厚后使用 `add` 或 `cut`。可用拉伸或旋转。
- 用 `nx10_job` 查询任务结果。`result.visible` 给出可见实体和片体数量，`summary` 也计入隐藏体。`history` 记录草图状态、全局极点坐标、特征父项数、表达式和可见体包围盒尺寸 `Envelope X Y Z`。设置 `step=true` 可另存 STEP。

| 操作 | 参数及条件 |
|---|---|
| `loft` 通过曲线组 | `sections` 按放样顺序列出至少两张截面草图 |
| `mesh` 通过曲线网格 | `sections` 和 `cross` 各至少两张，两组曲线应相交 |
| `sweep` 扫掠 | `sections` 至少一张，`guides` 为 1 至 3 张引导线草图 |
| `bridge` 桥接 | 在 `first` 和 `second` 两个片体上，按边端点连线的中点与 `firstNear`、`secondNear` 的距离选边，建立 G1 相切过渡 |
| `sew` 缝合 | `sheets` 列出至少两个可缝合的片体 |
| `trim` 修剪 | 将 `boundary` 草图沿 `direction` 投影到 `sheet`，保留片体上 `keep` 点所在区域 |
| `thicken` 加厚 | 仅可在最后对唯一剩余的 `sheet` 加厚。初始 `wall` 的正负决定方向，编辑 `_Wall` 时填正的厚度值 |

三维选边点、保留点和投影向量均按全局 XYZ 顺序填写。可运行的网格、扫掠及桥接缝合修剪示例见 [smoke-surface.js](smoke-surface.js)。

## 基础体工具示例

将以下参数传给 `nx10_create`。尺寸单位为毫米。长方体从最小坐标角沿 XYZ 展开，圆柱从底面中心沿 X、Y 或 Z 正向延伸。首项须用 new，后续可用 new 新建实体，或在单实体零件上用 add 求和、cut 求差。最多 100 个特征。

~~~json
{
  "features": [
    {"op":"new","type":"block","origin":[0,0,0],"size":[80,40,10]},
    {"op":"cut","type":"cylinder","origin":[40,20,-1],"axis":"Z","diameter":12,"height":12}
  ],
  "step": true
}
~~~

- `nx10_inspect` 接收本机 .prt 绝对路径 `part`，只读打开，返回当前零件中的实体数量、面数和近似包围盒。不会递归遍历装配组件。
- 两个工具均可设 `step=true` 导出 AP214 实体，要求安装 STEP214UG 转换器。检查 STEP 结束标记和实体记录。多实体时请再核对 model.log 的转换统计。输出可交给 [CAE-MCP](https://github.com/0xa9898/CAE-MCP) 的 `ansys231_project`。
- 设置 `NX_TRUSTED_JOURNALS` 后开放 `nx10_journal`。参数 `name` 是该目录下的 .vb 文件名，主文件名只用英文字母、数字、下划线或短横线。

## 自由曲面与鼠标预设

已注册的服务更新后，重新连接客户端或新建会话，在工具列表中确认 `nx10_freeform` 和 `nx10_mouse`。这两个工具都在独立 NX 会话中运行，使用随项目提供的固定 VB 日志，参数只写入任务目录的 `shape.dat`。无需 Python，也无需设置 `NX_TRUSTED_JOURNALS`。

### 创建曲面

将以下参数传给 `nx10_freeform`，生成一张 20 × 20 mm 的开放曲面并导出 STEP。坐标均为毫米。每行沿 U 方向，行与行之间沿 V 方向。控制点用于拉动曲面，曲面通常不经过内部控制点。此例中央控制点高 7 mm，实际曲面最高处为 3.25 mm。

~~~json
{
  "features": [{
    "type": "surface", "name": "Canopy",
    "poles": [
      [[0,0,2],  [10,0,2],  [20,0,2]],
      [[0,10,2], [10,10,7], [20,10,2]],
      [[0,20,2], [10,20,2], [20,20,2]]
    ]
  }],
  "step": true
}
~~~

### 创建封闭实体

同一工具也可用 `skin` 将六张边界曲面缝成实体。下面把同样的曲面与平底连接，再钻一个直径 4 mm 的孔。

~~~json
{
  "features": [
    {
      "type":"skin", "name":"Cover", "color":[0.2,0.6,0.7],
      "layers":[
        [
          [[0,0,0],[10,0,0],[20,0,0]],
          [[0,10,0],[10,10,0],[20,10,0]],
          [[0,20,0],[10,20,0],[20,20,0]]
        ],
        [
          [[0,0,2],[10,0,2],[20,0,2]],
          [[0,10,2],[10,10,7],[20,10,2]],
          [[0,20,2],[10,20,2],[20,20,2]]
        ]
      ]
    },
    {"type":"cylinder","name":"Drill","origin":[10,10,-1],"axis":"Z","diameter":4,"height":10},
    {"type":"cut","target":"Cover","tool":"Drill","results":["Cover"]}
  ],
  "step":true
}
~~~

- `surface.poles` 是矩形控制网格，行、列各 2 至 64 个点。每个点是 [x,y,z]。各方向采用端点夹持的均匀 B 样条，次数为该方向控制点数减一，最高三次，所有权重为 1。
- `skin.layers` 依次给出 2 至 32 个相同尺寸、方向一致的网格。首尾层决定上下表面。中间层仅用四周控制点塑造侧壁。缝合容差为 0.001 mm。避免网格折叠、退化或自交。
- `block` 和 `cylinder` 使用前文的尺寸和坐标参数，分别创建具名实体，不填 op。可选 `fillet` 给所有边倒圆角。`cut` 会消耗两个现有实体，按 NX 返回顺序为结果命名，继承目标颜色。结果数量必须与 `results` 长度相同。
- 名称以英文字母开头，仅含英文字母、数字、下划线，最多 30 个字符，当前对象名不区分大小写。可选 `color` 是三个 0 至 1 的 RGB 分量，自动匹配 NX 调色板。每次最多 150 步、50000 个控制点，同时最多保留 32 个体。
- 用 `nx10_job` 轮询。几何一致性错误会使任务失败。`result.geometry` 包含实体数、片体数、每个体的精确包围盒和实体干涉对。干涉仅报告，不阻止保存。曲面的实际尺寸请看 `geometry.bounds`，普通 `summary` 的近似包围盒可能更大。单独的片体无法直接用于实体静力分析。

### 复用成人右手鼠标

向 `nx10_mouse` 发送 `{"scale":1,"step":true}` 即可生成 12 个实体。默认比例 1，约 122.4 × 73.6 × 45.8 mm。可用 0.5 至 2 等比缩放整个外观模型。默认只保存 PRT。自定义造型可以参考 [mouse.js](mouse.js) 中的截面、掌托、侧键和滚轮参数。它使用同一套 `nx10_freeform` 特征。

## 安装与调用

在 Windows 上安装 Node.js 22.12 或更高版本及已授权的 Siemens NX 10.0。先从能正常启动该软件的 PowerShell 进入项目目录，再运行以下命令。服务使用标准输入输出，不监听网络端口。

~~~powershell
npm ci --ignore-scripts
npm test
$node = (Get-Command node.exe).Source
$entry = (Resolve-Path .\server.js).Path
codex mcp add nx10 --env "UGII_BASE_DIR=$env:UGII_BASE_DIR" --env "UGII_ROOT_DIR=$env:UGII_ROOT_DIR" -- $node $entry
codex mcp get nx10
~~~

在新会话中调用 `nx10_info` 确认程序路径。其他 MCP 客户端将 command 设为 node.exe 的绝对路径，args 设为仅包含 server.js 绝对路径的数组，传入相同的安装环境变量。各程序的许可证由本机管理。卸载注册用 `codex mcp remove nx10`。

## 任务与文件

- 提交后使用 `nx10_job` 查询返回的 `id`。建议间隔数秒轮询，直到状态为 `completed` 或 `failed`。成功时查看 `result` 和 `dir`，失败时检查目录中的日志。程序是否存在由 info 检查，许可证在运行时验证。
- 每个服务进程同时执行一个任务。保持客户端连接至任务结束。异常中断可能留下 `unknown` 状态或独立运行的子进程，重试前检查原任务。没有自动超时或清理机制。
- 默认输出到项目内的 `jobs/<UUID>/`，可通过 `MCP_JOB_DIR` 指定单独的本地绝对路径。推荐短路径。任务目录已加入 .gitignore，请按需备份或清理。客户端可收到路径、结果和部分日志，避免在敏感项目中暴露这些信息。
- 仅处理来源可信的本地文件。默认关闭自定义脚本。启用后脚本具有当前用户权限，任务目录不提供安全隔离。只使用经过审查、不可由不可信用户写入的独立目录。脚本可从环境变量 `MCP_RUN_DIR` 获取当前任务目录。脚本任务只检查进程退出码，仍需核实输出。


## 验证

`npm test` 通过真实 MCP 客户端验证握手、工具发现和输入校验，不启动 NX。`npm run smoke` 会实际启动 NX 两次，生成上述零件、验证 STEP 包含实体、核对一个实体和七个面，再重开 PRT 比较报告。

`npm run smoke:freeform` 通过真实 MCP 请求测试混合片体和实体、单独片体、实体干涉、鼠标及 PRT 重开。

`npm run smoke:sketch` 实测草图拉伸、修改尺寸副本、重开验证、旋转轴套与横孔、多边形拉伸和凸台。

`npm run smoke:surface` 实测上壳的草图约束、曲面关联、改尺寸和重开，并验证曲线网格、扫掠、桥接、缝合、修剪和 STEP 导出。所有 smoke 命令均需本机 NX 许可证。
