# @mp-doctor/presets

[English](./README.md) | 简体中文

MP Doctor 官方规则预设。

```sh
pnpm add -D @mp-doctor/presets
```

使用 `production` 检查发布产物，使用 `size` 检查体积预算、未使用资源和重复依赖，使用 `legacy` 按目标版本检查语法和兼容性。

在 `size` 预设中，`mp/multiple-dependency-versions` 比较产物中保留的 npm 清单版本，`mp/duplicate-script` 检查内容相同的非空脚本。可按需启用 `mp/unused-page` 和 `mp/unused-style`，检查静态路由无法到达的页面和可能未使用的样式类。

[使用文档](https://mp-doctor.ntnyq.dev/zh/)
