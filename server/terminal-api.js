// server/terminal-api.js - Zusätzliche API-Endpoints für Terminal-Interaktion
const path = require('path');
const fs = require('fs').promises;
const readline = require('readline');
const chalk = require('chalk');

class TerminalAPI {
  constructor(cwd, app) {
    this.cwd = cwd;
    this.app = app;
    this.commandHistory = [];
    this.commandIndex = 0;
  }

  setupTerminalRoutes() {
    // Terminal-Kommando-Interface (wie SSH/CLI)
    this.app.post('/api/terminal/command', async (req, res) => {
      const { command, args = [] } = req.body;
      
      try {
        const result = await this.executeCommand(command, args);
        
        // Speichere in History
        this.commandHistory.push({ command, args, timestamp: new Date() });
        if (this.commandHistory.length > 100) {
          this.commandHistory = this.commandHistory.slice(-100);
        }
        
        res.json({
          success: true,
          output: result.output,
          exitCode: result.exitCode,
          timestamp: new Date().toISOString()
        });
      } catch (error) {
        res.json({
          success: false,
          error: error.message,
          output: `❌ Error: ${error.message}`,
          exitCode: 1
        });
      }
    });

    // Command History
    this.app.get('/api/terminal/history', (req, res) => {
      res.json({
        history: this.commandHistory.slice(-20).map((cmd, i) => ({
          id: this.commandHistory.length - 20 + i,
          command: cmd.command,
          args: cmd.args,
          timestamp: cmd.timestamp
        }))
      });
    });

    // Autocomplete-Vorschläge
    this.app.get('/api/terminal/autocomplete', async (req, res) => {
      const { prefix } = req.query;
      
      const commands = [
        'analyze', 'clean', 'report', 'structure',
        'tree', 'stats', 'help', 'config',
        'dry-run', 'apply', 'backup', 'restore'
      ];
      
      const suggestions = commands.filter(cmd => 
        cmd.startsWith(prefix.toLowerCase())
      );
      
      res.json({ suggestions });
    });

    // Datei-Vorschau
    this.app.get('/api/terminal/preview', async (req, res) => {
      const { file } = req.query;
      
      if (!file) {
        return res.status(400).json({ error: 'File parameter required' });
      }
      
      try {
        const filePath = path.resolve(this.cwd, file);
        const content = await fs.readFile(filePath, 'utf-8');
        
        // Syntax Highlighting (simplified)
        const lines = content.split('\n').slice(0, 50); // Erste 50 Zeilen
        const highlighted = lines.map((line, i) => ({
          number: i + 1,
          content: this.highlightSyntax(line)
        }));
        
        res.json({
          exists: true,
          path: file,
          lines: highlighted,
          totalLines: content.split('\n').length,
          truncated: content.split('\n').length > 50
        });
      } catch (error) {
        res.status(404).json({ 
          exists: false,
          error: error.message 
        });
      }
    });

    // Live File Watching
    this.app.get('/api/terminal/watch/:sessionId', (req, res) => {
      const { sessionId } = req.params;
      
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');
      
      const filesToWatch = ['package.json', 'src', 'lib'];
      const watchers = [];
      
      // Setup watchers
      filesToWatch.forEach(file => {
        const fullPath = path.join(this.cwd, file);
        
        try {
          const watcher = fs.watch(fullPath, { recursive: true }, (eventType, filename) => {
            if (filename) {
              res.write(`data: ${JSON.stringify({
                type: 'file_change',
                data: {
                  event: eventType,
                  file: filename,
                  timestamp: new Date().toISOString()
                }
              })}\n\n`);
            }
          });
          
          watchers.push(watcher);
        } catch (error) {
          // Ignore
        }
      });
      
      // Cleanup
      req.on('close', () => {
        watchers.forEach(watcher => watcher.close());
      });
    });
  }

  async executeCommand(command, args) {
    const commands = {
      'analyze': this.cmdAnalyze.bind(this),
      'clean': this.cmdClean.bind(this),
      'report': this.cmdReport.bind(this),
      'structure': this.cmdStructure.bind(this),
      'tree': this.cmdTree.bind(this),
      'stats': this.cmdStats.bind(this),
      'help': this.cmdHelp.bind(this),
      'config': this.cmdConfig.bind(this),
      'dry-run': this.cmdDryRun.bind(this),
      'apply': this.cmdApply.bind(this),
      'backup': this.cmdBackup.bind(this),
      'restore': this.cmdRestore.bind(this),
      'ls': this.cmdLs.bind(this),
      'cat': this.cmdCat.bind(this)
    };

    if (commands[command]) {
      return await commands[command](args);
    } else {
      return {
        output: `❌ Unknown command: ${command}\nType 'help' for available commands`,
        exitCode: 1
      };
    }
  }

  async cmdAnalyze(args) {
    const { Analyzer } = require('../lib/analyzer');
    const analyzer = new Analyzer(require('../config/defaults.js'));
    
    const entryPoints = await analyzer.detectEntryPoints(this.cwd);
    const report = await analyzer.analyze(this.cwd, entryPoints);
    
    const summary = `📊 Analysis Complete:
    Files: ${report.metadata.analyzedFiles}
    Unused Files: ${report.unusedFiles.length}
    Unused Exports: ${report.unusedExports.length}
    Unused Imports: ${report.unusedImports.length}
    Health Score: ${this.calculateHealthScore(report)}%`;
    
    return { output: summary, exitCode: 0 };
  }

  async cmdClean(args) {
    const { Reporter } = require('../lib/reporter');
    const { Cleaner } = require('../lib/cleaner');
    
    const reporter = new Reporter(this.cwd);
    const latestReport = await reporter.getLatestReport();
    
    if (!latestReport) {
      return {
        output: '❌ No analysis report found. Run `analyze` first.',
        exitCode: 1
      };
    }
    
    const report = await reporter.loadReport(latestReport);
    const dryRun = args.includes('--dry-run');
    
    const cleaner = new Cleaner(require('../config/defaults.js'));
    const result = await cleaner.clean(report, this.cwd, {
      dryRun,
      interactive: false,
      yes: true
    });
    
    const action = dryRun ? 'Would remove' : 'Removed';
    const output = `${dryRun ? '🧪 DRY RUN' : '🧹 CLEANUP'}:
    ${action} ${result.fileRemovals} files
    ${action} ${result.itemsRemoved.total} items
    Size reduction: ${this.formatBytes(result.totalSizeReduction)}`;
    
    return { output, exitCode: 0 };
  }

  async cmdTree(args) {
    const TreeUtils = require('../lib/tree-utils');
    const files = await this.scanProjectFiles();
    const filePaths = files.map(f => path.relative(this.cwd, f));
    
    const tree = TreeUtils.createTreeFromCurrentStructure(this.cwd, filePaths);
    const ascii = TreeUtils.formatTreeToAscii(tree, true);
    
    return { output: ascii, exitCode: 0 };
  }

  async cmdHelp(args) {
    const helpText = `🧹 DeadCode Terminal - Available Commands:

    📊 ANALYSIS
      analyze           - Analyze project for dead code
      structure         - Analyze repository structure
    
    🧹 CLEANUP
      clean             - Clean dead code
      clean --dry-run   - Preview cleanup changes
      dry-run           - Alias for clean --dry-run
      apply             - Apply cleanup changes
    
    📁 FILES & STRUCTURE
      tree              - Show project file tree
      stats             - Show project statistics
      ls [path]         - List directory contents
      cat <file>        - Show file contents
    
    ⚙️  CONFIGURATION
      config            - Show current configuration
      config set <key> <value> - Update configuration
    
    🔧 UTILITIES
      backup            - Create backup
      restore <id>      - Restore from backup
      help              - Show this help
    
    💡 TIPS:
      - Use Tab for autocomplete
      - Use ↑/↓ for command history
      - Add --help to any command for details`;
    
    return { output: helpText, exitCode: 0 };
  }

  async cmdLs(args) {
    const targetPath = args[0] || '.';
    const fullPath = path.resolve(this.cwd, targetPath);
    
    try {
      const entries = await fs.readdir(fullPath, { withFileTypes: true });
      
      const files = [];
      const dirs = [];
      
      for (const entry of entries) {
        if (entry.name.startsWith('.')) continue;
        
        try {
          const stats = await fs.stat(path.join(fullPath, entry.name));
          
          const entryObj = {
            name: entry.name,
            type: entry.isDirectory() ? 'dir' : 'file',
            size: stats.size,
            modified: stats.mtime
          };
          
          if (entry.isDirectory()) {
            dirs.push(entryObj);
          } else {
            files.push(entryObj);
          }
        } catch (error) {
          // Skip unreadable entries
        }
      }
      
      // Sortieren
      dirs.sort((a, b) => a.name.localeCompare(b.name));
      files.sort((a, b) => a.name.localeCompare(b.name));
      
      const output = [
        `📁 Directory: ${targetPath}`,
        '',
        '📂 Directories:',
        ...dirs.map(d => `  ${chalk.cyan(d.name.padEnd(30))} ${this.formatBytes(d.size)}`),
        '',
        '📄 Files:',
        ...files.map(f => `  ${chalk.white(f.name.padEnd(30))} ${this.formatBytes(f.size).padStart(10)} ${f.modified.toISOString().split('T')[0]}`),
        '',
        `Total: ${dirs.length} directories, ${files.length} files`
      ].join('\n');
      
      return { output, exitCode: 0 };
    } catch (error) {
      return { output: `❌ Error: ${error.message}`, exitCode: 1 };
    }
  }

  calculateHealthScore(report) {
    const totalItems = 
      (report.unusedFiles?.length || 0) +
      (report.unusedExports?.length || 0) +
      (report.unusedImports?.length || 0);
    
    const totalFiles = report.metadata?.analyzedFiles || 1;
    const ratio = totalItems / totalFiles;
    
    if (ratio < 0.01) return 95;
    if (ratio < 0.05) return 80;
    if (ratio < 0.1) return 60;
    return 30;
  }

  formatBytes(bytes) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  }

  highlightSyntax(line) {
    // Einfaches Syntax-Highlighting für Terminal
    return line
      .replace(/\/\/.*$/g, chalk.gray('$&'))
      .replace(/\/\*[\s\S]*?\*\//g, chalk.gray('$&'))
      .replace(/(import|export|from|require|function|const|let|var|class|return|if|else|for|while)/g, chalk.cyan('$1'))
      .replace(/('.*?'|".*?")/g, chalk.green('$1'))
      .replace(/(\d+)/g, chalk.yellow('$1'))
      .replace(/(\/\/.*)/g, chalk.gray('$1'));
  }

  async scanProjectFiles() {
    const { glob } = require('glob');
    const patterns = ['**/*.js', '**/*.jsx', '**/*.ts', '**/*.tsx'];
    const ignore = ['**/node_modules/**', '**/dist/**', '**/build/**'];
    
    const files = [];
    for (const pattern of patterns) {
      const matches = await glob(pattern, {
        cwd: this.cwd,
        ignore,
        absolute: true,
        nodir: true
      });
      files.push(...matches);
    }
    
    return files;
  }

  // Weitere Command-Implementierungen...
  async cmdStats() { /* ... */ }
  async cmdReport() { /* ... */ }
  async cmdStructure() { /* ... */ }
  async cmdConfig() { /* ... */ }
  async cmdDryRun() { /* ... */ }
  async cmdApply() { /* ... */ }
  async cmdBackup() { /* ... */ }
  async cmdRestore() { /* ... */ }
  async cmdCat() { /* ... */ }
}

module.exports = { TerminalAPI };