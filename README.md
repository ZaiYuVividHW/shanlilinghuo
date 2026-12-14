# 山里灵活

「山里灵活」是一款完全无需网络的离线三维地图查看软件，可在 Windows 和 Android 上运行，现已支持京津冀地区。沿山径转动视角，比较等高线与坡面光影，点选山脊读出地表高度。当前版本 **0.7.1**，示例区域为京津冀。

![清水尖附近的山径、道路、隧道和等高线，取自程序内置回放](docs/qingshuijian.png)

清水尖 · 应用内实拍。道路和地名 © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)，ODbL 1.0。地形及等高线基于 Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved. [完整署名和使用告知](licenses/attribution.txt)

## 打开第一张地图

仓库只含程序、制图工具和示例截图。需要另备兼容的 YAN1 格式地图包（扩展名为 .bjmap）。从原始数据制包见[构建指南](docs/BUILD.md)。

- **浏览器**　用支持 WebGL 2 和 DecompressionStream 的浏览器打开 [web/index.html](web/index.html)，选择本地地图包。Windows 也可双击「直接打开地图.cmd」。
- **Windows**　将地图命名为「京津冀.bjmap」，放在仓库根目录。运行下面两行命令。启动器只监听本机回环地址，按需读取地图。
- **Android**　把地图嵌入 APK 后安装，详见[构建指南](docs/BUILD.md)。需 Android 8.0 或更高版本及支持上述能力的 WebView。

```powershell
.\tools\windows.cmd
.\YanShan.exe
```

## 试一次山地浏览

1. 在右上菜单跳转到清水尖。左键平移，滚轮缩放，按住右键拖动可旋转、倾斜。触屏用双指缩放、旋转或同向上下拖动。
2. 打开等高线，点击地面读高度。切换日夜和坡面光影，观察山脊两侧的差别。点左上山形按钮回到潭柘寺。
3. 跳转京蔚高速。虚线表示隧道，洞内高度沿两端地表高度插值。山体遮挡使用当前可见的地形采样，细窄山脊可能误判。
4. 移动画面后，橙色箭头指向标记，蓝色指向当前位置，灰色指向上次定位。截图可能包含位置，分享前请检查。

高程表示地表，树冠与建筑会影响读数。地图采用固定日期快照，山径现状可能变化。

## 参与开发

| 目录 | 内容 |
| --- | --- |
| [web](web) | 地图包读取、地形绘制、图层、定位与基准回放 |
| [tools](tools) | Windows 启动器、Android 打包、引擎补丁和离线制图 |
| [android](android) | Android WebView 宿主及本地文件接口 |
| [check](check) | 读取器、隧道遮挡检查和高程源文件校验清单 |

[版本历史](CHANGELOG.md) · [贡献指南](CONTRIBUTING.md) · [数据与引擎许可](licenses/README.md) · [依赖许可](licenses/dependencies.txt)

项目自有代码采用 [MIT 许可证](LICENSE)。第三方代码及数据保留各自许可：MapLibre GL JS 见 licenses/MapLibre.txt，地图包中的 OpenStreetMap 矢量与 Copernicus 高程数据见[数据与引擎许可](licenses/README.md)，均不在 MIT 授权范围内。
