# lsdocs

This project aims to be a next-generation documentation processor, built
on an LSP-style protocol, written in Rust and extensible in any
programming language. Building static websites is its most common use;
render plugins can produce other formats too, such as LaTeX or PDF.

See it in action: <https://lsdocs.github.io>.

## Repositories

An arrow points from a repository to one it depends on. A dashed arrow is
a test-only (dev) dependency. Changes that cross repositories land in the
same order, dependencies first: a repository is bumped only after
everything it points to.

```mermaid
flowchart TB
    bench["lsdocs-bench"] -. runs .-> lsdocs["lsdocs"]
    lsdocs --> plugins["plugins"]
    lsdocs --> parsers["parsers"]
    plugins -.-> parsers
    plugins --> sdk["lsdocs-plugin-sdk"]
    parsers --> sdk
    lsdocs --> sdk
    sdk --> protocol["lsdocs-protocol"]
    protocol --> doctree["lsdocs-doctree"]
```

- [lsdocs](https://github.com/lsdocs/lsdocs): the host and CLI
- [lsdocs-bench](https://github.com/lsdocs/lsdocs-bench): benchmarks of `lsdocs build`
- [lsdocs-plugin-sdk](https://github.com/lsdocs/lsdocs-plugin-sdk): the plugin SDK for Rust, Python, Node.js and Lua
- [lsdocs-protocol](https://github.com/lsdocs/lsdocs-protocol): the wire protocol and its spec
- [lsdocs-doctree](https://github.com/lsdocs/lsdocs-doctree): the document tree
- Parsers:
  - [lsdocs-markdown](https://github.com/lsdocs/lsdocs-markdown)
  - [lsdocs-rst](https://github.com/lsdocs/lsdocs-rst)
- Plugins:
  - [lsdocs-transform-toc](https://github.com/lsdocs/lsdocs-transform-toc)
  - [lsdocs-transform-highlight](https://github.com/lsdocs/lsdocs-transform-highlight)
  - [lsdocs-transform-nav](https://github.com/lsdocs/lsdocs-transform-nav)
  - [lsdocs-transform-links](https://github.com/lsdocs/lsdocs-transform-links)
  - [lsdocs-extras](https://github.com/lsdocs/lsdocs-extras)
  - [lsdocs-sphinx-addons](https://github.com/lsdocs/lsdocs-sphinx-addons) (also uses lsdocs-rst)
  - [lsdocs-ext-ref](https://github.com/lsdocs/lsdocs-ext-ref)
  - [lsdocs-render-html](https://github.com/lsdocs/lsdocs-render-html)
  - [lsdocs-apidoc](https://github.com/lsdocs/lsdocs-apidoc): the API documentation framework
    - [lsdocs-apidoc-python](https://github.com/lsdocs/lsdocs-apidoc-python)
    - [lsdocs-apidoc-typescript](https://github.com/lsdocs/lsdocs-apidoc-typescript)
    - [lsdocs-apidoc-rust](https://github.com/lsdocs/lsdocs-apidoc-rust)
    - [lsdocs-apidoc-clang](https://github.com/lsdocs/lsdocs-apidoc-clang)
    - [lsdocs-apidoc-lua](https://github.com/lsdocs/lsdocs-apidoc-lua)
