# 马原刷题 · Cool Slate Liquid Glass

基于 **Vite + React + TypeScript** 构建的纯前端静态刷题与左右划闪卡网站，采用冷灰（Nordic Slate）Apple Liquid Glass 物理折射视觉风格与无侧栏单焦点布局。

## 核心功能

- **内置《马克思主义基本原理》310 题**：已按老师考纲剔除全部多选题，保留单选 245 题、判断 50 题、辨析 15 题；为 15 道辨析题补充参考辨析理由，为第五章缺失答案的 3 道单选标注参考答案与核对提醒。
- **左右划动闪卡模式**：支持点击 / `Space` 3D 翻转看答案；支持手机单指或电脑鼠标/方向键**左滑加入错题再复习**、**右滑标为已掌握**。
- **专项刷题与背题**：按章节（导论～第七章）、题型、关键词筛选，支持断点续刷、随机乱序、打乱选项、错题本、收藏夹与随堂个人笔记。
- **自定义题库导入与备份**：支持纯浏览器本地导入 `.xlsx / .xls / .csv / .json` 自定义题库（兼容原 Excel 表头并提供模板下载），支持 JSON 进度与笔记备份导入导出。
- **真实物理折射 Liquid Glass**：内置 Snell 折射定律 SVG `feDisplacementMap` 滤镜（Chrome / Edge 启用实时边缘折射，Safari / Firefox 自动平滑回退至高通透磨砂玻璃），内置冷灰、银白、深空灰、黑曜与自定义壁纸切换。

## 本地开发

```bash
npm install
npm run dev
```

## 构建部署

推送至 `main` 分支后，`.github/workflows/deploy.yml` 会自动构建并发布至 GitHub Pages。
