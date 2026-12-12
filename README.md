# CAD-MCP · Siemens NX 10.0

用 MCP 客户端调用 NX Open 的 run_journal.exe，在独立批处理会话中创建、检查和导出零件。不会接管当前 NX 窗口，未保存的改动不会被读取。

可以对客户端说「用 NX 创建一块 80 × 40 × 10 mm 的板，中心钻直径 12 mm 的通孔，导出 STEP 并核对实体数和面数。」

## 工具示例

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
