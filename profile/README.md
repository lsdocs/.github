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
    lsdocs["<b>lsdocs</b><br/>host and CLI"]
    bench["lsdocs-bench"]

    subgraph core [Core]
        direction TB
        sdk["lsdocs-plugin-sdk<br/>Rust, Python, Node.js, Lua"]
        protocol["lsdocs-protocol"]
        doctree["lsdocs-doctree"]
    end

    subgraph parsers [Parsers]
        markdown["lsdocs-markdown"]
        rst["lsdocs-rst"]
    end

    subgraph plugins [Plugins]
        toc["lsdocs-transform-toc"]
        highlight["lsdocs-transform-highlight"]
        nav["lsdocs-transform-nav"]
        links["lsdocs-transform-links"]
        extras["lsdocs-extras"]
        sphinx["lsdocs-sphinx-addons"]
        extref["lsdocs-ext-ref"]
        html["lsdocs-render-html"]
    end

    subgraph apidoc_group [API documentation]
        apidoc["lsdocs-apidoc<br/>framework"]
        python["lsdocs-apidoc-python"]
        typescript["lsdocs-apidoc-typescript"]
        rust["lsdocs-apidoc-rust"]
        clang["lsdocs-apidoc-clang"]
    end

    bench -. runs .-> lsdocs
    lsdocs --> plugins
    lsdocs --> parsers
    lsdocs --> python & typescript & rust & clang
    lsdocs --> sdk

    python & typescript & rust & clang --> apidoc
    sphinx --> rst
    plugins -.-> parsers
    apidoc_group -.-> parsers

    plugins --> sdk
    parsers --> sdk
    apidoc_group --> sdk
    sdk --> protocol
    protocol --> doctree
```
