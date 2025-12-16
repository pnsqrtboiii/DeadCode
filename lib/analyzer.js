const path = require("path");
const fs = require("fs").promises;
const parser = require("@babel/parser");
const traverse = require("@babel/traverse").default;
const t = require("@babel/types");
const { glob } = require("glob");
const chalk = require("chalk");
const ora = require("ora").default;

class Analyzer {
  constructor(config) {
    this.config = config;
    this.fileMap = new Map();
    this.importGraph = new Map();
    this.entryPoints = new Set();
    this.usedFiles = new Set();
    this.stats = {
      startTime: null,
      endTime: null,
      filesScanned: 0,
      filesParsed: 0,
      errors: 0,
      memoryUsage: [],
    };
  }

  async analyze(cwd, entryPoints = []) {
    this.stats.startTime = Date.now();
    this.entryPoints = new Set(entryPoints.map(ep => path.resolve(cwd, ep)));
    this.cwd = cwd;

    const spinner = ora({
      text: 'Analyzing project...',
      color: 'cyan'
    }).start();

    try {
      // Phase 1: Find all files
      spinner.text = 'Scanning for JavaScript files...';
      await this.scanFiles(cwd);
      
      console.log(chalk.gray(`Found ${this.fileMap.size} files to analyze`));
      
      if (this.config.debug) {
        console.log(chalk.cyan('Entry points:'));
        for (const ep of this.entryPoints) {
          const relative = path.relative(cwd, ep);
          const exists = this.fileMap.has(ep);
          console.log(chalk[exists ? 'green' : 'red'](`  ${relative} ${exists ? '✓' : '✗'}`));
        }
      }

      this.logMemoryUsage("After scanning");

      // Phase 2: Parse files in chunks
      spinner.text = "Parsing files...";
      await this.parseFilesInChunks();

      // Phase 3: Analyze imports/exports
      spinner.text = "Analyzing dependencies...";
      this.analyzeDependencies();

      this.logMemoryUsage("After dependency analysis");

      // Phase 4: Find unused code
      spinner.text = "Detecting dead code...";
      const report = await this.detectDeadCode();

      this.stats.endTime = Date.now();
      report.metadata.analysisDuration =
        this.stats.endTime - this.stats.startTime;
      report.metadata.stats = this.stats;
      report.metadata.memoryPeak = Math.max(...this.stats.memoryUsage);

      spinner.succeed(chalk.green("Analysis completed!"));

      this.cleanup();

      return report;
    } catch (error) {
      spinner.fail(chalk.red("Analysis failed!"));
      throw error;
    }
  }

  async scanFiles(cwd) {
    const patterns = this.config.extensions.map(ext => `**/*${ext}`);
    const ignorePatterns = this.config.ignorePatterns;

    console.log(chalk.gray(`Working directory: ${cwd}`));
    console.log(chalk.yellow(`Will ignore patterns like: ${ignorePatterns.slice(0, 3).join(', ')}...`));

    for (const pattern of patterns) {
      try {
        const files = await glob(pattern, {
          cwd,
          ignore: ignorePatterns,
          absolute: false,
          nodir: true
        });

        console.log(chalk.gray(`Pattern "${pattern}": Found ${files.length} files`));
        
        const filteredFiles = files.filter(relativePath => {
          const lowerPath = relativePath.toLowerCase();
          return !lowerPath.includes('node_modules') &&
                 !lowerPath.includes('/dist/') &&
                 !lowerPath.includes('/build/') &&
                 !lowerPath.includes('.git/') &&
                 !lowerPath.includes('coverage/');
        });
        
        console.log(chalk.gray(`After manual filter: ${filteredFiles.length} files`));
        
        for (const relativePath of filteredFiles) {
          const filePath = path.resolve(cwd, relativePath);
          
          try {
            const stats = await fs.stat(filePath);
            if (stats.size <= this.config.maxFileSize) {
              this.fileMap.set(filePath, {
                path: filePath,
                relativePath: relativePath,
                size: stats.size,
                content: null,
                ast: null,
                imports: new Map(),
                exports: { named: new Map(), default: null, namespace: null, reExports: [] },
                bindings: new Map(),
                references: new Map(),
                declarations: new Map(),
                errors: []
              });
              this.stats.filesScanned++;
            }
          } catch (error) {}
        }
      } catch (error) {
        console.log(chalk.red(`Error with pattern ${pattern}: ${error.message}`));
      }
    }
    
    console.log(chalk.green(`✓ Files for analysis: ${this.fileMap.size}`));
  }

  async parseFilesInChunks() {
    const parserOptions = {
      sourceType: "module",
      plugins: this.config.parserPlugins,
      errorRecovery: true,
      attachComments: false,
      ranges: false,
    };

    const filePaths = Array.from(this.fileMap.keys());
    const chunkSize = 50;

    for (let i = 0; i < filePaths.length; i += chunkSize) {
      const chunk = filePaths.slice(i, i + chunkSize);
      await Promise.all(
        chunk.map(async (filePath) => {
          await this.parseSingleFile(filePath, parserOptions);
        })
      );

      if (global.gc) {
        global.gc();
      }

      this.logMemoryUsage(
        `Parsed ${Math.min(i + chunkSize, filePaths.length)}/${
          filePaths.length
        } files`
      );
    }
  }

  async parseSingleFile(filePath, parserOptions) {
    const fileData = this.fileMap.get(filePath);

    try {
      const content = await fs.readFile(filePath, "utf-8");

      try {
        const ast = parser.parse(content, {
          ...parserOptions,
          sourceFilename: filePath,
        });

        fileData.ast = ast;
        this.extractFileData(fileData, ast, content);
        fileData.ast = null;
        this.stats.filesParsed++;
      } catch (parseError) {
        fileData.errors.push(`Parse error: ${parseError.message}`);
        this.stats.errors++;
      }
    } catch (error) {
      fileData.errors.push(`Read error: ${error.message}`);
      this.stats.errors++;
    }
  }

  extractFileData(fileData, ast, content) {
    fileData.imports.clear();
    fileData.exports.named.clear();
    fileData.exports.reExports = [];
    fileData.references.clear();
    fileData.declarations.clear();

    traverse(ast, {
      ImportDeclaration: (path) => {
        const source = path.node.source.value;
        const specifiers = path.node.specifiers.map((s) => ({
          local: s.local.name,
          imported: t.isImportDefaultSpecifier(s)
            ? "default"
            : t.isImportNamespaceSpecifier(s)
            ? "*"
            : s.imported.name,
          type: t.isImportDefaultSpecifier(s)
            ? "default"
            : t.isImportNamespaceSpecifier(s)
            ? "namespace"
            : "named",
        }));

        fileData.imports.set(source, {
          source,
          specifiers,
          node: path.node,
          isSideEffect: specifiers.length === 0,
        });
      },

      CallExpression: (path) => {
        if (
          t.isIdentifier(path.node.callee, { name: "require" }) &&
          path.node.arguments.length === 1 &&
          t.isStringLiteral(path.node.arguments[0])
        ) {
          const source = path.node.arguments[0].value;
          fileData.imports.set(source, {
            source,
            specifiers: [],
            node: path.node,
            isSideEffect: false,
          });
        }
      },

      ExportNamedDeclaration: (path) => {
        if (path.node.source) {
          // Re-export
          const specifiers = path.node.specifiers.map(specifier => {
            if (t.isExportSpecifier(specifier)) {
              return {
                type: 'ExportSpecifier',
                local: specifier.local ? specifier.local.name : specifier.exported.name,
                exported: specifier.exported.name,
                node: specifier
              };
            } else if (t.isExportDefaultSpecifier(specifier)) {
              return {
                type: 'ExportDefaultSpecifier',
                local: 'default',
                exported: 'default',
                node: specifier
              };
            } else if (t.isExportNamespaceSpecifier(specifier)) {
              return {
                type: 'ExportNamespaceSpecifier',
                local: '*',
                exported: specifier.exported.name,
                node: specifier
              };
            }
            return null;
          }).filter(Boolean);

          fileData.exports.reExports.push({
            source: path.node.source.value,
            specifiers,
            node: path.node,
            isReExportAll: path.node.specifiers.length === 0
          });
        } else if (path.node.declaration) {
          const declaration = path.node.declaration;
          this.extractExportDeclaration(fileData, declaration, path.node);
        } else {
          path.node.specifiers.forEach((specifier) => {
            if (t.isExportSpecifier(specifier)) {
              fileData.exports.named.set(specifier.exported.name, {
                name: specifier.exported.name,
                node: specifier,
                binding: specifier.local.name,
              });
            }
          });
        }
      },

      ExportDefaultDeclaration: (path) => {
        const declaration = path.node.declaration;
        let binding = null;

        if (t.isIdentifier(declaration)) {
          binding = declaration.name;
        } else if (t.isFunctionDeclaration(declaration) && declaration.id) {
          binding = declaration.id.name;
        } else if (t.isClassDeclaration(declaration) && declaration.id) {
          binding = declaration.id.name;
        }

        fileData.exports.default = {
          name: "default",
          node: path.node,
          binding,
        };
      },

      ExportAllDeclaration: (path) => {
        fileData.exports.namespace = {
          name: "*",
          node: path.node,
          source: path.node.source.value,
        };
      },

      Identifier: (path) => {
        if (
          path.parentKey === "property" &&
          path.parent.type === "MemberExpression"
        ) {
          return;
        }

        const name = path.node.name;
        if (!fileData.references.has(name)) {
          fileData.references.set(name, []);
        }

        fileData.references.get(name).push({
          type: this.getReferenceType(path),
          location: path.node.loc
            ? {
                line: path.node.loc.start.line,
                column: path.node.loc.start.column,
              }
            : null,
        });
      },
    });

    this.collectDeclarations(fileData);
  }

  extractExportDeclaration(fileData, declaration, exportNode) {
    if (t.isFunctionDeclaration(declaration) && declaration.id) {
      fileData.exports.named.set(declaration.id.name, {
        name: declaration.id.name,
        node: exportNode,
        binding: declaration.id.name,
      });
    } else if (t.isClassDeclaration(declaration) && declaration.id) {
      fileData.exports.named.set(declaration.id.name, {
        name: declaration.id.name,
        node: exportNode,
        binding: declaration.id.name,
      });
    } else if (t.isVariableDeclaration(declaration)) {
      declaration.declarations.forEach((declarator) => {
        if (t.isIdentifier(declarator.id)) {
          fileData.exports.named.set(declarator.id.name, {
            name: declarator.id.name,
            node: exportNode,
            binding: declarator.id.name,
          });
        }
      });
    }
  }

  analyzeDependencies() {
    this.buildImportGraph();

    if (this.config.debug) {
      let unresolvedCount = 0;
      for (const [filePath, fileData] of this.fileMap) {
        for (const importInfo of fileData.imports.values()) {
          const resolved = this.resolveImportPath(importInfo.source, filePath);
          if (!resolved) {
            console.log(
              chalk.yellow(
                `❓ Unresolved: ${importInfo.source} in ${path.basename(
                  filePath
                )}`
              )
            );
            unresolvedCount++;
          }
        }
      }
      console.log(chalk.yellow(`Total unresolved imports: ${unresolvedCount}`));
    }
  }

  buildImportGraph() {
    // Initialize graph
    for (const filePath of this.fileMap.keys()) {
      this.importGraph.set(filePath, new Set());
    }

    // Add edges
    for (const [filePath, fileData] of this.fileMap) {
      const dependencies = this.importGraph.get(filePath);

      // Add direct imports
      for (const importInfo of fileData.imports.values()) {
        try {
          const resolvedPath = this.resolveImportPath(
            importInfo.source,
            filePath
          );

          // Skip assets (CSS, images, etc.)
          if (
            typeof resolvedPath === "string" &&
            resolvedPath.startsWith("ASSET:")
          ) {
            continue;
          }

          if (resolvedPath && this.fileMap.has(resolvedPath)) {
            dependencies.add(resolvedPath);
          }
        } catch (error) {
          // Skip unresolved imports
        }
      }

      // Add re-export sources (important for barrel files like index.js)
      for (const reExport of fileData.exports.reExports) {
        try {
          const resolvedPath = this.resolveImportPath(
            reExport.source,
            filePath
          );

          if (resolvedPath && this.fileMap.has(resolvedPath)) {
            dependencies.add(resolvedPath);
          }
        } catch (error) {
          // Skip unresolved re-exports
        }
      }
    }
  }

  collectDeclarations(fileData) {
    if (!fileData.ast) return;
    
    traverse(fileData.ast, {
      VariableDeclarator: (path) => {
        const node = path.node;
        const parent = path.parent;
        
        const isConst = parent.kind === 'const';
        const isLet = parent.kind === 'let';
        const isVar = parent.kind === 'var';
        
        const isUseState = node.init && 
                          node.init.type === 'CallExpression' &&
                          node.init.callee.type === 'Identifier' &&
                          node.init.callee.name === 'useState';
        
        if (node.id.type === 'Identifier') {
          const varName = node.id.name;
          if (!fileData.declarations.has(varName)) {
            fileData.declarations.set(varName, []);
          }
          
          fileData.declarations.get(varName).push({
            type: isUseState ? 'state' : 'variable',
            kind: parent.kind,
            node: node,
            location: node.id.loc,
            isUseState: isUseState,
            isExported: this.isExported(path)
          });
          
        } else if (node.id.type === 'ArrayPattern' && isUseState) {
          node.id.elements.forEach((element, index) => {
            if (element && element.type === 'Identifier') {
              const varName = element.name;
              if (!fileData.declarations.has(varName)) {
                fileData.declarations.set(varName, []);
              }
              
              const isState = index === 0;
              const isSetter = index === 1;
              
              fileData.declarations.get(varName).push({
                type: isState ? 'state' : 'setter',
                kind: parent.kind,
                node: element,
                location: element.loc,
                isUseState: true,
                isExported: this.isExported(path),
                pairedWith: isState ? element.name + (index === 0 ? 'Setter' : 'State') : null
              });
            }
          });
          
        } else if (node.id.type === 'ArrayPattern') {
          node.id.elements.forEach(element => {
            if (element && element.type === 'Identifier') {
              const varName = element.name;
              if (!fileData.declarations.has(varName)) {
                fileData.declarations.set(varName, []);
              }
              
              fileData.declarations.get(varName).push({
                type: 'variable',
                kind: parent.kind,
                node: element,
                location: element.loc,
                isDestructured: true,
                isExported: this.isExported(path)
              });
            }
          });
          
        } else if (node.id.type === 'ObjectPattern') {
          node.id.properties.forEach(prop => {
            if (prop.type === 'ObjectProperty' && 
                prop.key.type === 'Identifier' &&
                prop.value.type === 'Identifier') {
              
              const varName = prop.value.name;
              if (!fileData.declarations.has(varName)) {
                fileData.declarations.set(varName, []);
              }
              
              fileData.declarations.get(varName).push({
                type: 'variable',
                kind: parent.kind,
                node: prop.value,
                location: prop.value.loc,
                isDestructured: true,
                isExported: this.isExported(path)
              });
            }
          });
        }
      },
      
      FunctionDeclaration: (path) => {
        if (path.node.id && path.node.id.type === 'Identifier') {
          const funcName = path.node.id.name;
          if (!fileData.declarations.has(funcName)) {
            fileData.declarations.set(funcName, []);
          }
          
          fileData.declarations.get(funcName).push({
            type: 'function',
            kind: 'function',
            node: path.node,
            location: path.node.id.loc,
            isExported: this.isExported(path)
          });
        }
      },
      
      ClassDeclaration: (path) => {
        if (path.node.id && path.node.id.type === 'Identifier') {
          const className = path.node.id.name;
          if (!fileData.declarations.has(className)) {
            fileData.declarations.set(className, []);
          }
          
          fileData.declarations.get(className).push({
            type: 'class',
            kind: 'class',
            node: path.node,
            location: path.node.id.loc,
            isExported: this.isExported(path)
          });
        }
      },
      
      Function: (path) => {
        const node = path.node;
        
        node.params.forEach(param => {
          if (param.type === 'Identifier') {
            const paramName = param.name;
            if (!fileData.declarations.has(paramName)) {
              fileData.declarations.set(paramName, []);
            }
            
            fileData.declarations.get(paramName).push({
              type: 'parameter',
              kind: 'param',
              node: param,
              location: param.loc,
              isExported: false
            });
          } else if (param.type === 'RestElement' && 
                    param.argument.type === 'Identifier') {
            const paramName = param.argument.name;
            if (!fileData.declarations.has(paramName)) {
              fileData.declarations.set(paramName, []);
            }
            
            fileData.declarations.get(paramName).push({
              type: 'parameter',
              kind: 'rest',
              node: param.argument,
              location: param.argument.loc,
              isExported: false
            });
          }
        });
      }
    }, this);
  }
  
  isExported(path) {
    let current = path;
    while (current) {
      if (current.node.type === 'ExportNamedDeclaration' ||
          current.node.type === 'ExportDefaultDeclaration') {
        return true;
      }
      current = current.parentPath;
    }
    return false;
  }

  resolveImportPath(source, basePath) {
    const ext = path.extname(source);
    if (ext && !this.config.extensions.includes(ext.toLowerCase())) {
      return null;
    }
    
    if (!source.startsWith('.')) {
      return null;
    }
    
    const baseDir = path.dirname(basePath);
    const resolved = path.resolve(baseDir, source);
    
    if (this.fileMap.has(resolved)) {
      return resolved;
    }
    
    const extensions = this.config.extensions;
    for (const ext of extensions) {
      const withExt = resolved + (path.extname(resolved) ? '' : ext);
      if (this.fileMap.has(withExt)) {
        return withExt;
      }
      
      if (path.extname(resolved)) {
        const replacedExt = resolved.replace(path.extname(resolved), ext);
        if (this.fileMap.has(replacedExt)) {
          return replacedExt;
        }
      }
    }
    
    for (const ext of extensions) {
      const indexPath = path.join(resolved, `index${ext}`);
      if (this.fileMap.has(indexPath)) {
        return indexPath;
      }
    }
    
    return null;
  }

  async detectEntryPoints(cwd) {
    const packagePath = path.join(cwd, 'package.json');
    if (await this.fileExists(packagePath)) {
      try {
        const pkg = JSON.parse(await fs.readFile(packagePath, 'utf-8'));
        
        if (pkg.main) {
          const mainPath = path.resolve(cwd, pkg.main);
          if (await this.fileExists(mainPath)) {
            return [pkg.main];
          }
        }
        
        const scripts = pkg.scripts || {};
        const devScript = scripts.dev || scripts.start;
        if (devScript && devScript.includes('vite')) {
          const viteEntries = ['src/main.jsx', 'src/main.js', 'src/main.tsx', 'src/main.ts'];
          for (const entry of viteEntries) {
            const fullPath = path.resolve(cwd, entry);
            if (await this.fileExists(fullPath)) {
              return [entry];
            }
          }
        }
      } catch (error) {}
    }
    
    const defaultEntries = [
      'src/main.jsx', 'src/main.js', 'src/main.tsx', 'src/main.ts',
      'src/index.jsx', 'src/index.js', 'src/index.tsx', 'src/index.ts',
      'src/App.jsx', 'src/App.js', 'src/App.tsx', 'src/App.ts',
      'main.jsx', 'main.js', 'main.tsx', 'main.ts',
      'index.jsx', 'index.js', 'index.tsx', 'index.ts',
      'app.jsx', 'app.js', 'app.tsx', 'app.ts'
    ];
    
    for (const entry of defaultEntries) {
      const fullPath = path.resolve(cwd, entry);
      if (await this.fileExists(fullPath)) {
        return [entry];
      }
    }
    
    try {
      const htmlFiles = await glob('**/*.html', { cwd, nodir: true });
      for (const htmlFile of htmlFiles) {
        const content = await fs.readFile(path.resolve(cwd, htmlFile), 'utf-8');
        if (content.includes('<script') && content.includes('src=')) {
          const match = content.match(/<script[^>]*src="([^"]+\.(js|jsx|ts|tsx))"/);
          if (match) {
            const scriptSrc = match[1];
            const scriptPath = path.resolve(path.dirname(htmlFile), scriptSrc);
            const normalizedPath = path.relative(cwd, scriptPath);
            if (await this.fileExists(scriptPath)) {
              return [normalizedPath];
            }
          }
        }
      }
    } catch (error) {}
    
    const srcFiles = await glob('src/**/*.{js,jsx,ts,tsx}', { cwd, nodir: true });
    if (srcFiles.length > 0) {
      return srcFiles.slice(0, 5);
    }
    
    const allJsFiles = await glob('**/*.{js,jsx,ts,tsx}', { 
      cwd, 
      nodir: true,
      ignore: ['**/node_modules/**', '**/dist/**', '**/build/**']
    });
    
    return allJsFiles.slice(0, 10);
  }

  async fileExists(filePath) {
    try {
      await fs.access(filePath);
      return true;
    } catch {
      return false;
    }
  }

  async detectDeadCode() {
    this.markEntryPoints();
    this.findUsedFiles();
    this.analyzeExportUsage();
    return this.generateReport();
  }

  markEntryPoints() {
    for (const entryPoint of this.entryPoints) {
      if (this.fileMap.has(entryPoint)) {
        this.usedFiles.add(entryPoint);
      }
    }
  }

  findUsedFiles() {
    const queue = Array.from(this.usedFiles);
    const visited = new Set();

    while (queue.length > 0) {
      const current = queue.shift();
      if (visited.has(current)) continue;

      visited.add(current);
      const dependencies = this.importGraph.get(current) || new Set();

      for (const dep of dependencies) {
        if (dep && !visited.has(dep)) {
          queue.push(dep);
          this.usedFiles.add(dep);
        }
      }
    }
  }

  analyzeExportUsage() {
    const exportImportMap = new Map();

    for (const [filePath, fileData] of this.fileMap) {
      for (const importInfo of fileData.imports.values()) {
        const sourcePath = this.resolveImportPath(importInfo.source, filePath);
        if (!sourcePath || !this.fileMap.has(sourcePath)) continue;

        const sourceFile = this.fileMap.get(sourcePath);

        for (const specifier of importInfo.specifiers) {
          const exportName = specifier.imported;

          if (!exportImportMap.has(sourcePath)) {
            exportImportMap.set(sourcePath, new Map());
          }

          const fileMap = exportImportMap.get(sourcePath);
          if (!fileMap.has(exportName)) {
            fileMap.set(exportName, new Set());
          }

          fileMap.get(exportName).add(filePath);
        }
      }
    }

    for (const [sourcePath, exports] of exportImportMap) {
      const sourceFile = this.fileMap.get(sourcePath);
      if (!sourceFile) continue;

      for (const [exportName, importers] of exports) {
        if (exportName === "default" && sourceFile.exports.default) {
          sourceFile.exports.default.isUsed = importers.size > 0;
        } else if (sourceFile.exports.named.has(exportName)) {
          const exportInfo = sourceFile.exports.named.get(exportName);
          exportInfo.isUsed = importers.size > 0;
        } else if (exportName === "*" && sourceFile.exports.namespace) {
          sourceFile.exports.namespace.isUsed = importers.size > 0;
        }
      }
    }
  }

  generateReport() {
    const report = {
      metadata: {
        generatedAt: new Date().toISOString(),
        entryPoints: Array.from(this.entryPoints),
        totalFiles: this.fileMap.size,
        analyzedFiles: this.stats.filesParsed,
        filesWithErrors: this.stats.errors
      },
      unusedFiles: [],
      unusedExports: [],
      unusedImports: [],
      unusedFunctions: [],
      unusedVariables: [],
      unusedStates: [],
      unusedClasses: [],
      unusedParameters: [],
      warnings: [],
      errors: []
    };

    for (const fileData of this.fileMap.values()) {
      if (
        !this.usedFiles.has(fileData.path) &&
        !this.entryPoints.has(fileData.path)
      ) {
        report.unusedFiles.push({
          path: fileData.relativePath,
          size: fileData.size,
          reason: "Not reachable from entry points",
        });
      }

      for (const [name, exportInfo] of fileData.exports.named) {
        if (!exportInfo.isUsed) {
          report.unusedExports.push({
            file: fileData.relativePath,
            name,
            type: "named",
            location: exportInfo.node?.loc,
          });
        }
      }

      if (fileData.exports.default && !fileData.exports.default.isUsed) {
        report.unusedExports.push({
          file: fileData.relativePath,
          name: "default",
          type: "default",
          location: fileData.exports.default.node?.loc,
        });
      }

      for (const importInfo of fileData.imports.values()) {
        if (!importInfo.isSideEffect) {
          for (const specifier of importInfo.specifiers) {
            const refs = fileData.references.get(specifier.local) || [];
            if (refs.length === 0) {
              report.unusedImports.push({
                file: fileData.relativePath,
                source: importInfo.source,
                imported: specifier.imported,
                local: specifier.local,
                location: importInfo.node?.loc,
              });
            }
          }
        }
      }

      this.findUnusedDeclarations(fileData, report);

      if (fileData.errors.length > 0) {
        report.errors.push({
          file: fileData.relativePath,
          errors: fileData.errors,
        });
      }
    }

    return report;
  }

  getReferenceType(path) {
    const parent = path.parent;
    
    if (t.isVariableDeclarator(parent) && parent.id === path.node) {
      return 'declaration';
    }
    
    if ((t.isArrayPattern(parent) || t.isObjectPattern(parent)) &&
        t.isVariableDeclarator(parent.parent) && 
        parent.parent.id === parent) {
      return 'declaration';
    }
    
    if (t.isFunction(parent) && parent.params.includes(path.node)) {
      return 'declaration';
    }
    
    if (t.isFunctionDeclaration(parent) && parent.id === path.node) {
      return 'declaration';
    }
    
    if (t.isClassDeclaration(parent) && parent.id === path.node) {
      return 'declaration';
    }
    
    if (t.isCallExpression(parent) && parent.callee === path.node) {
      return 'call';
    } else if (t.isAssignmentExpression(parent) && parent.left === path.node) {
      return 'write';
    } else if (t.isUpdateExpression(parent)) {
      return 'write';
    }
    
    return 'read';
  }

  findUnusedDeclarations(fileData, report) {
    if (!this.config.analysis) {
      this.config.analysis = {
        detectUnusedVariables: true,
        detectUnusedFunctions: true,
        detectUnusedClasses: true,
        detectUnusedImports: true,
        detectUnusedExports: true
      };
    }
    
    if (!this.config.analysis.detectUnusedVariables &&
        !this.config.analysis.detectUnusedFunctions &&
        !this.config.analysis.detectUnusedClasses) {
      return;
    }
    
    for (const [varName, declarations] of fileData.declarations) {
      const references = fileData.references.get(varName) || [];
      
      const isExported = declarations.some(decl => decl.isExported) ||
                         fileData.exports.named.has(varName) ||
                         (fileData.exports.default && 
                          fileData.exports.default.binding === varName);
      
      if (isExported) {
        continue;
      }
      
      const nonDeclarationRefs = references.filter(ref => 
        ref.type !== 'declaration' && ref.type !== 'write'
      );
      
      const isUsed = nonDeclarationRefs.length > 0;
      
      declarations.forEach(declaration => {
        if (!isUsed) {
          const item = {
            file: fileData.relativePath,
            name: varName,
            type: declaration.type,
            kind: declaration.kind,
            location: declaration.location
          };
          
          switch (declaration.type) {
            case 'function':
              if (this.config.analysis.detectUnusedFunctions) {
                report.unusedFunctions.push(item);
              }
              break;
              
            case 'class':
              if (this.config.analysis.detectUnusedClasses) {
                report.unusedClasses.push(item);
              }
              break;
              
            case 'state':
              if (this.config.analysis.detectUnusedVariables) {
                report.unusedStates.push(item);
              }
              break;
              
            case 'parameter':
              if (this.config.analysis.detectUnusedVariables) {
                report.unusedParameters.push(item);
              }
              break;
              
            case 'variable':
            case 'setter':
            default:
              if (this.config.analysis.detectUnusedVariables) {
                const isConservative = this.config.conservativePatterns.some(pattern => 
                  pattern.test(varName)
                );
                
                if (!isConservative) {
                  report.unusedVariables.push(item);
                }
              }
              break;
          }
        }
      });
    }
  }

  logMemoryUsage(phase) {
    const usage = process.memoryUsage();
    this.stats.memoryUsage.push(usage.heapUsed);

    const usedMB = Math.round(usage.heapUsed / 1024 / 1024);
    const totalMB = Math.round(usage.heapTotal / 1024 / 1024);

    if (usedMB > 500) {
      console.log(
        chalk.yellow(
          `⚠️  High memory usage at ${phase}: ${usedMB}MB/${totalMB}MB`
        )
      );
    }
  }

  cleanup() {
    for (const fileData of this.fileMap.values()) {
      fileData.imports.clear();
      fileData.exports.named.clear();
      fileData.references.clear();
      fileData.exports.reExports = [];
      fileData.errors = [];
    }

    this.importGraph.clear();
    this.usedFiles.clear();

    if (global.gc) {
      global.gc();
    }
  }
}

module.exports = { Analyzer };