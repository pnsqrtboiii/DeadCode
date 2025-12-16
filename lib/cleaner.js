const path = require('path');
const fs = require('fs').promises;
const parser = require('@babel/parser');
const traverse = require('@babel/traverse').default;
const t = require('@babel/types');
const generate = require('@babel/generator').default;
const chalk = require('chalk');
const ora = require('ora').default;

class Cleaner {
  constructor(config) {
    this.config = config;
  }

  async clean(report, cwd, options = {}) {
    const {
      dryRun = false,
      interactive = false,
      yes = false
    } = options;

    const result = {
      dryRun,
      backupCreated: false,
      backupPath: null,
      fileRemovals: 0,
      itemsRemoved: {
        exports: 0,
        imports: 0,
        functions: 0,
        variables: 0,
        classes: 0,
        states: 0,
        parameters: 0
      },
      totalSizeReduction: 0,
      changedFiles: []
    };

    // Berechne total initial
    result.itemsRemoved.total = 0;

    // Create backup if not dry run
    if (!dryRun && !yes) {
      result.backupPath = await this.createBackup(cwd, report);
      result.backupCreated = true;
    }

    const spinner = ora({
      text: 'Cleaning dead code...',
      color: 'cyan'
    }).start();

    try {
      // Remove unused files
      if (report.unusedFiles.length > 0) {
        spinner.text = 'Removing unused files...';
        result.fileRemovals = await this.removeFiles(
          report.unusedFiles,
          cwd,
          dryRun,
          interactive && !yes
        );
      }

      // Process other dead code items
      const itemsByFile = this.groupItemsByFile(report);
      
      for (const [relativePath, items] of itemsByFile) {
        const filePath = path.resolve(cwd, relativePath);
        
        spinner.text = `Processing ${path.basename(relativePath)}...`;
        
        const fileResult = await this.processFile(
          filePath,
          items,
          { dryRun, interactive: interactive && !yes }
        );
        
        // Update counts
        Object.keys(result.itemsRemoved).forEach(key => {
          if (key !== 'total') { // total separat berechnen
            result.itemsRemoved[key] += fileResult.itemsRemoved[key] || 0;
          }
        });
        
        result.totalSizeReduction += fileResult.sizeReduction || 0;
        
        if (fileResult.modified) {
          result.changedFiles.push(relativePath);
        }
      }

      // Berechne total am Ende
      result.itemsRemoved.total = 
        result.itemsRemoved.exports +
        result.itemsRemoved.imports +
        result.itemsRemoved.functions +
        result.itemsRemoved.variables +
        result.itemsRemoved.classes +
        result.itemsRemoved.states +
        result.itemsRemoved.parameters;

      spinner.succeed(chalk.green('Cleanup completed!'));

      return result;

    } catch (error) {
      spinner.fail(chalk.red('Cleanup failed!'));
      throw error;
    }
  }

  async createBackup(cwd, report) {
    const backupDir = path.join(cwd, '.deadcode', 'backups', `backup-${Date.now()}`);
    await fs.mkdir(backupDir, { recursive: true });

    // Collect all files that will be modified
    const filesToBackup = new Set();
    
    // Add unused files
    report.unusedFiles.forEach(file => {
      filesToBackup.add(path.resolve(cwd, file.path));
    });

    // Add files with other dead code items
    [
      ...report.unusedExports,
      ...report.unusedImports,
      ...report.unusedFunctions,
      ...report.unusedVariables,
      ...report.unusedClasses,
      ...report.unusedStates,
      ...report.unusedParameters
    ].forEach(item => {
      if (item && item.file) {
        filesToBackup.add(path.resolve(cwd, item.file));
      }
    });

    // Copy files
    for (const filePath of filesToBackup) {
      try {
        const relativePath = path.relative(cwd, filePath);
        const backupPath = path.join(backupDir, relativePath);
        
        await fs.mkdir(path.dirname(backupPath), { recursive: true });
        await fs.copyFile(filePath, backupPath);
      } catch (error) {
        // Skip files that don't exist
      }
    }

    return backupDir;
  }

  async removeFiles(files, cwd, dryRun, interactive) {
    let removedCount = 0;
    
    for (const fileInfo of files) {
      const filePath = path.resolve(cwd, fileInfo.path);
      
      if (interactive) {
        const confirmed = await this.prompt(`Remove file ${fileInfo.path}?`);
        if (!confirmed) continue;
      }
      
      try {
        if (!dryRun) {
          await fs.unlink(filePath);
        }
        removedCount++;
        console.log(chalk.green(`  ✓ Removed: ${fileInfo.path}`));
      } catch (error) {
        console.log(chalk.yellow(`  ⚠️  Could not remove: ${fileInfo.path}`));
      }
    }
    
    return removedCount;
  }

  groupItemsByFile(report) {
    const itemsByFile = new Map();
    
    const addItem = (items, type) => {
      if (!items) return;
      items.forEach(item => {
        if (!item || !item.file) return;
        
        if (!itemsByFile.has(item.file)) {
          itemsByFile.set(item.file, []);
        }
        itemsByFile.get(item.file).push({ ...item, type });
      });
    };
    
    addItem(report.unusedExports, 'export');
    addItem(report.unusedImports, 'import');
    addItem(report.unusedFunctions, 'function');
    addItem(report.unusedVariables, 'variable');
    addItem(report.unusedClasses, 'class');
    addItem(report.unusedStates, 'state');
    addItem(report.unusedParameters, 'parameter');
    
    return itemsByFile;
  }

  async processFile(filePath, items, options) {
    const result = {
      modified: false,
      sizeReduction: 0,
      itemsRemoved: {
        exports: 0,
        imports: 0,
        functions: 0,
        variables: 0,
        classes: 0,
        states: 0,
        parameters: 0
      }
    };

    try {
      const content = await fs.readFile(filePath, 'utf-8');
      const ast = parser.parse(content, {
        sourceType: 'module',
        plugins: this.config.parserPlugins || ['jsx', 'typescript'],
        errorRecovery: true,
        attachComments: true
      });
      
      // Group items by type
      const exportsToRemove = items.filter(i => i.type === 'export');
      const importsToRemove = items.filter(i => i.type === 'import');
      const functionsToRemove = items.filter(i => i.type === 'function');
      const variablesToRemove = items.filter(i => i.type === 'variable');
      const classesToRemove = items.filter(i => i.type === 'class');
      const statesToRemove = items.filter(i => i.type === 'state');
      const parametersToRemove = items.filter(i => i.type === 'parameter');
      
      // DEBUG: Zeige was gefunden wurde
      if (items.length > 0) {
        console.log(chalk.gray(`  Processing ${items.length} items in ${path.basename(filePath)}`));
      }
      
      // Remove unused exports
      if (exportsToRemove.length > 0) {
        this.removeExportsFromAST(ast, exportsToRemove);
        result.itemsRemoved.exports += exportsToRemove.length;
        console.log(chalk.green(`    ✓ Removed ${exportsToRemove.length} exports`));
      }
      
      // Remove unused imports
      if (importsToRemove.length > 0) {
        this.removeImportsFromAST(ast, importsToRemove);
        result.itemsRemoved.imports += importsToRemove.length;
        console.log(chalk.green(`    ✓ Removed ${importsToRemove.length} imports`));
      }
      
      // Remove unused functions
      if (functionsToRemove.length > 0) {
        this.removeFunctionsFromAST(ast, functionsToRemove);
        result.itemsRemoved.functions += functionsToRemove.length;
        console.log(chalk.green(`    ✓ Removed ${functionsToRemove.length} functions`));
      }
      
      // Remove unused variables
      if (variablesToRemove.length > 0) {
        this.removeVariablesFromAST(ast, variablesToRemove);
        result.itemsRemoved.variables += variablesToRemove.length;
        console.log(chalk.green(`    ✓ Removed ${variablesToRemove.length} variables`));
      }
      
      // Remove unused classes
      if (classesToRemove.length > 0) {
        this.removeClassesFromAST(ast, classesToRemove);
        result.itemsRemoved.classes += classesToRemove.length;
        console.log(chalk.green(`    ✓ Removed ${classesToRemove.length} classes`));
      }
      
      // Remove unused states (same as variables)
      if (statesToRemove.length > 0) {
        this.removeVariablesFromAST(ast, statesToRemove);
        result.itemsRemoved.states += statesToRemove.length;
        console.log(chalk.green(`    ✓ Removed ${statesToRemove.length} states`));
      }
      
      // Note: Parameters are not removed as they are part of function signatures
      if (parametersToRemove.length > 0) {
        result.itemsRemoved.parameters += parametersToRemove.length;
        console.log(chalk.gray(`    ⓘ Found ${parametersToRemove.length} unused parameters (not removed)`));
      }
      
      // Generate new code only if something was modified
      if (result.itemsRemoved.exports > 0 || 
          result.itemsRemoved.imports > 0 ||
          result.itemsRemoved.functions > 0 ||
          result.itemsRemoved.variables > 0 ||
          result.itemsRemoved.classes > 0 ||
          result.itemsRemoved.states > 0) {
        
        const { code: newContent } = generate(ast, {
          retainLines: false,
          comments: true,
          concise: false,
          sourceMaps: false
        });
        
        if (newContent !== content) {
          result.modified = true;
          result.sizeReduction = content.length - newContent.length;
          
          if (!options.dryRun) {
            await fs.writeFile(filePath, newContent, 'utf-8');
            console.log(chalk.green(`    ✓ Modified file`));
          } else {
            console.log(chalk.yellow(`    ⚠️  Would modify file (dry run)`));
          }
        }
      }
      
    } catch (error) {
      console.log(chalk.yellow(`  ⚠️  Could not process ${path.basename(filePath)}: ${error.message}`));
    }
    
    return result;
  }

  removeExportsFromAST(ast, exportsToRemove) {
    const exportNames = new Set(exportsToRemove.map(e => e.name));
    
    traverse(ast, {
      ExportNamedDeclaration(path) {
        if (path.node.source) return; // Don't touch re-exports
        
        if (path.node.declaration) {
          const declaration = path.node.declaration;
          
          if (t.isFunctionDeclaration(declaration) && declaration.id &&
              exportNames.has(declaration.id.name)) {
            path.remove();
          } else if (t.isClassDeclaration(declaration) && declaration.id &&
                   exportNames.has(declaration.id.name)) {
            path.remove();
          } else if (t.isVariableDeclaration(declaration)) {
            const remaining = declaration.declarations.filter(declarator =>
              !t.isIdentifier(declarator.id) || !exportNames.has(declarator.id.name)
            );
            
            if (remaining.length === 0) {
              path.remove();
            } else if (remaining.length < declaration.declarations.length) {
              path.node.declaration.declarations = remaining;
            }
          }
        } else {
          const remaining = path.node.specifiers.filter(specifier =>
            !t.isExportSpecifier(specifier) || !exportNames.has(specifier.exported.name)
          );
          
          if (remaining.length === 0) {
            path.remove();
          } else {
            path.node.specifiers = remaining;
          }
        }
      },
      
      ExportDefaultDeclaration(path) {
        if (exportNames.has('default')) {
          path.remove();
        }
      }
    });
  }

  removeImportsFromAST(ast, importsToRemove) {
    const importsBySource = new Map();
    
    importsToRemove.forEach(imp => {
      if (!importsBySource.has(imp.source)) {
        importsBySource.set(imp.source, new Set());
      }
      importsBySource.get(imp.source).add(imp.local);
    });
    
    traverse(ast, {
      ImportDeclaration(path) {
        const source = path.node.source.value;
        const toRemove = importsBySource.get(source);
        
        if (!toRemove) return;
        
        const remaining = path.node.specifiers.filter(specifier => {
          if (t.isImportDefaultSpecifier(specifier)) {
            return !toRemove.has(specifier.local.name);
          } else if (t.isImportSpecifier(specifier)) {
            return !toRemove.has(specifier.local.name);
          } else if (t.isImportNamespaceSpecifier(specifier)) {
            return !toRemove.has(specifier.local.name);
          }
          return true;
        });
        
        if (remaining.length === 0) {
          path.remove();
        } else {
          path.node.specifiers = remaining;
        }
      }
    });
  }

  removeFunctionsFromAST(ast, functionsToRemove) {
    const functionNames = new Set(functionsToRemove.map(f => f.name));
    
    traverse(ast, {
      FunctionDeclaration(path) {
        const node = path.node;
        if (node.id && functionNames.has(node.id.name)) {
          path.remove();
        }
      },
      
      VariableDeclarator(path) {
        // Handle function expressions assigned to variables
        const node = path.node;
        if (node.id && node.id.type === 'Identifier' && 
            functionNames.has(node.id.name) &&
            (t.isFunctionExpression(node.init) || t.isArrowFunctionExpression(node.init))) {
          
          const parent = path.parent;
          if (parent.declarations.length === 1) {
            path.parentPath.remove();
          } else {
            path.remove();
          }
        }
      }
    });
  }

  removeVariablesFromAST(ast, variablesToRemove) {
    const variableNames = new Set(variablesToRemove.map(v => v.name));
    
    traverse(ast, {
      VariableDeclarator(path) {
        const node = path.node;
        
        // Simple variable declarations
        if (node.id && node.id.type === 'Identifier' && 
            variableNames.has(node.id.name)) {
          
          const parent = path.parent;
          if (parent.declarations.length === 1) {
            path.parentPath.remove();
          } else {
            path.remove();
          }
        }
        
        // Handle destructuring (simple cases only)
        else if (node.id && (node.id.type === 'ArrayPattern' || node.id.type === 'ObjectPattern')) {
          // For simplicity, we only remove entire destructuring if ALL variables are unused
          const elements = node.id.type === 'ArrayPattern' ? node.id.elements : node.id.properties;
          const allUnused = elements.every(elem => {
            if (!elem) return true;
            const elemName = elem.type === 'Identifier' ? elem.name : 
                           (elem.value && elem.value.type === 'Identifier' ? elem.value.name : null);
            return elemName && variableNames.has(elemName);
          });
          
          if (allUnused && elements.length > 0) {
            const parent = path.parent;
            if (parent.declarations.length === 1) {
              path.parentPath.remove();
            } else {
              path.remove();
            }
          }
        }
      }
    });
  }

  removeClassesFromAST(ast, classesToRemove) {
    const classNames = new Set(classesToRemove.map(c => c.name));
    
    traverse(ast, {
      ClassDeclaration(path) {
        const node = path.node;
        if (node.id && classNames.has(node.id.name)) {
          path.remove();
        }
      },
      
      VariableDeclarator(path) {
        // Handle class expressions assigned to variables
        const node = path.node;
        if (node.id && node.id.type === 'Identifier' && 
            classNames.has(node.id.name) &&
            t.isClassExpression(node.init)) {
          
          const parent = path.parent;
          if (parent.declarations.length === 1) {
            path.parentPath.remove();
          } else {
            path.remove();
          }
        }
      }
    });
  }

  async prompt(question) {
    const readline = require('readline');
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout
    });

    return new Promise((resolve) => {
      rl.question(`${chalk.yellow('?')} ${question} (y/N) `, (answer) => {
        rl.close();
        resolve(answer.toLowerCase() === 'y');
      });
    });
  }
}

module.exports = { Cleaner };