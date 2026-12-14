# 构建指南

在 Windows x64 上从仓库根目录运行。只编译查看器可直接使用已备好的地图，无需下载原始高程和 OSM。开发版的地图文件名固定为「京津冀.bjmap」。

## Windows

安装带 .NET Framework 4.x 编译器的 Windows 环境。脚本使用系统目录下的 Framework64/v4.0.30319/csc.exe。执行下列命令，保留输出的 YanShan.exe 与 web、licenses 和地图在同一目录。

```powershell
.\tools\windows.cmd
.\YanShan.exe
```

## Android 开发包

需要 Python 3.11+、JDK 17、Android SDK Platform 35 和 Build Tools 35.0.0。设置 JAVA_HOME 与 ANDROID_HOME 指向各自安装根目录。确认根目录的京津冀.bjmap 可用。

```powershell
python tools/android.py
```

输出 YanShan.apk 和 check/apk.txt。脚本优先使用用户目录下的 .android/debug.keystore，若不存在则在 build 下生成开发密钥。签名不同的 APK 不能直接覆盖原安装。请保管好密钥，正式发行需另定签名方案。包名沿用 cn.zaiyu.yanshan。

## 从原始数据生成京津冀地图

请用独立工作副本和空的 build 目录。预留数 GB 的中间文件空间。依赖按 Windows 本地开发环境列出，制图使用 Python 3.15、Node.js 26 和 npm。PowerShell 下先创建虚拟环境。

```powershell
python -m venv .venv
$env:Path = "$PWD\.venv\Scripts;$env:Path"
python -m pip install -r requirements.txt
npm ci --ignore-scripts
New-Item -ItemType Directory -Force data, DEM
```

1. 准备 [Geofabrik 河北快照](https://download.geofabrik.de/asia/china/hebei/hebei-261212.osm.pbf)，放入 data/hebei-261212.osm.pbf。脚本校验[指定散列](../licenses/README.md)。外部归档可能轮换，其他日期需重新核对边界、数据和测试预期。
2. 把 [清单](../check/required.json)中的 39 幅原始 GeoTIFF 放入 DEM。也可运行以下下载器，第一行只列地址，第二行联网下载，第三行离线核查。确认 39 幅全通过。
3. 运行最后一行。脚本提取 OSM、生成地形和等高线、写入隧道数据、无损重编码、应用引擎补丁、编译 Windows 并校验读取器。现有同名地图会阻止启动。成功后可单独构建 Android 包。

```powershell
python tools/download.py --all --list
python tools/download.py --all
python tools/download.py --all --status
.\tools\rebuild.ps1
```

已有地图可跳过制图，运行 npm ci --ignore-scripts 和 python tools/engine.py 重建 MapLibre 5.24.1 补丁。仓库已包含打过补丁的 JS 和 CSS。

## 验证与回放

- node check/sight.mjs 检查隧道遮挡，无需地图或 npm 依赖。
- npm run reader 需要依赖、已编译的 Windows 程序及京津冀 0.7.1 数据。结果写入 check/reader.json。
- 在「地图设置 → 性能基准」中回放三段固定路线。保持窗口尺寸、帧率档位与雾设置一致，比较中位 FPS、P95 帧间隔和长帧数。
- 自动回放使用 Edge、websocket-client 和已编译的 Windows 程序。执行 python tools/runbench.py sample standard load shots，结果在 bench/sample。以 before 开头的标签需要同级 0.7 旧版。
