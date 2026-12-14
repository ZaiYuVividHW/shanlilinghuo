# 山里灵活 0.7.1 · 京津冀离线地图包数据许可

## OpenStreetMap 底图

`京津冀.bjmap` 的 v 和 s 条目是 OpenStreetMap 河北提取区（含北京、天津）的矢量瓦片与地名索引，按 ODbL 1.0 提供。显示地图时保留 `attribution.txt` 中的 OpenStreetMap 贡献者署名。对外分发衍生数据库时应按 ODbL 同条件提供数据库，或提供适用的修改文件及获取途径。地图包头含分区偏移和压缩长度，v 为 gzip MVT，s 为 gzip JSON。`ODbL-1.0.html` 是许可条款的离线副本。[OpenStreetMap 版权与许可](https://www.openstreetmap.org/copyright) · [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/)

底图快照来自 Geofabrik 河北提取区归档 hebei-261212.osm.pbf，含北京、天津。原始文件 SHA-256 为 e057de6d2be4e47f1b0fcb8a29cc738d646518dd6eb05d3542e378ccc24422b9。p 存储压缩隧道示意线，走向来自 OpenStreetMap，洞内高度按地表采样估算。[原始矢量数据](https://download.geofabrik.de/asia/china/hebei/hebei-261212.osm.pbf)

## Copernicus 高程与等高线

地图包中的 d 无损 WebP 高程瓦片（旧版为 PNG） 与 c 等高线 MVT 由 Copernicus DEM GLO-30 Public 的 AWS Open Data COG 数据制成。AWS 声明源数据为 2021 版，分辨率为标称 30 m，产品为数字表面模型（DSM）。适用 `Copernicus-DEM-licences.pdf` 最后一节 `COP-DEM-GLO-30-F Global 30m Full, Free & Open`。第 4 条授予复制、分发、传播和调整权，第 6 条规定修改后的指定署名、免责告知、避免暗示官方认可及下游条件。展示和分发时保留 `attribution.txt` 中的高程署名与使用告知。向下游授予传播或分发权时应使其遵守相同的第 6 条义务。 [ESA 许可原文](https://dataspace.copernicus.eu/sites/default/files/media/files/2025-06/copernicus_contributing_mission_data_access_v2_cop_dem_licenses.pdf) · [AWS 开放数据登记](https://registry.opendata.aws/copernicus-dem/) · [AWS COG 处理说明](https://copernicus-dem-30m.s3.amazonaws.com/readme.html)

© DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved.

依法或受委托负责 Copernicus 计划的组织不对 Copernicus WorldDEM-30 的任何使用承担责任。

## 地图引擎

本版使用 MapLibre GL JS 5.24.1，保留 MapLibre.txt。源码包的 tools/engine.py 记录了本地修改，本版 web/compare.js 提供逐瓦片的雾效控制。引擎修改涉及拖拽与滚轮、远裁剪与雾、地形贴图过滤、失效重绘及地形着色父瓦片缓存。
