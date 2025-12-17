// server/terminal-ui.js
const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs').promises;
const chalk = require('chalk');
const { Analyzer } = require('../lib/analyzer');
const { Cleaner } = require('../lib/cleaner');
//const { Reporter } = require('../lib/reporter');

const { DebugReporter } = require('../lib/debug-reporter');
const Reporter = DebugReporter; // Verwende DebugReporter

const { StructureOptimizer } = require('../lib/structure-optimizer');
const { StructureReporter } = require('../lib/structure-reporter');
const TreeUtils = require('../lib/tree-utils');

class TerminalUIServer {
  constructor(cwd, config) {
    this.cwd = cwd;
    this.config = config;
    this.app = express();
    this.server = null;
    this.port = 0;
    this.sessions = new Map();
    this.activeTasks = new Map();
    
    this.setupMiddleware();
    this.setupStaticFiles();
    this.setupRoutes();
  }

  setupMiddleware() {
    this.app.use(cors());
    this.app.use(express.json());
    this.app.use(express.urlencoded({ extended: true }));
    
    // Request logging im Terminal-Stil
    this.app.use((req, res, next) => {
      const timestamp = new Date().toISOString().split('T')[1].split('.')[0];
      const method = req.method.padEnd(7);
      const url = req.url;
      console.log(chalk.gray(`[${timestamp}] ${chalk.cyan(method)} ${url}`));
      next();
    });
  }

  setupStaticFiles() {
    const publicDir = path.join(__dirname, '../public/terminal');
    this.app.use(express.static(publicDir));
    this.app.use('/assets', express.static(path.join(__dirname, '../assets')));
  }

  setupRoutes() {
    // API Routes
    this.app.get('/api/status', this.handleStatus.bind(this));
    this.app.get('/api/project', this.handleProjectInfo.bind(this));

    this.app.post('/api/analyze', this.handleAnalyze.bind(this));
    this.app.get('/api/analyze/:id', this.handleAnalysisStatus.bind(this));
  this.app.get('/api/analyze/latest', this.handleLatestAnalysis.bind(this));
  this.app.get('/api/analyze/list', this.handleAnalysisList.bind(this));

    this.app.post('/api/structure', this.handleStructureAnalyze.bind(this));
    this.app.get('/api/tree/current', this.handleCurrentTree.bind(this));
    this.app.get('/api/tree/proposed', this.handleProposedTree.bind(this));
    this.app.post('/api/clean/dry-run', this.handleCleanDryRun.bind(this));
    this.app.post('/api/clean/apply', this.handleCleanApply.bind(this));
    this.app.post('/api/shutdown', this.handleShutdown.bind(this));

     // Terminal Command Interface
  this.app.post('/api/terminal/command', this.handleTerminalCommand.bind(this));
  
  // File Browser API
  this.app.get('/api/files/list', this.handleFileList.bind(this));
  this.app.get('/api/files/preview', this.handleFilePreview.bind(this));
  
  // Config API
  this.app.get('/api/config', this.handleGetConfig.bind(this));
  this.app.put('/api/config', this.handleUpdateConfig.bind(this));
    
    // WebSocket-like streaming für Terminal-Output
    this.app.get('/api/stream/:sessionId', this.handleStream.bind(this));
    
    // Fallback: Alle anderen Routes zur Terminal-UI
    this.app.get('*', (req, res) => {
      res.sendFile(path.join(__dirname, '../public/terminal/index.html'));
    });
  }

async handleLatestAnalysis(req, res) {
  console.log('📋 GET /api/analyze/latest called');
  
  try {
    const reportsDir = path.join(this.cwd, '.deadcode', 'reports');
    console.log('📋 Reports directory:', reportsDir);
    
    try {
      await fs.access(reportsDir);
      console.log('📋 Reports directory exists');
    } catch (err) {
      console.log('📋 Reports directory does not exist');
      return res.status(404).json({ 
        success: false,
        error: 'No analysis reports directory found',
        message: 'Run an analysis first'
      });
    }
    
    // Lade alle JSON-Dateien im Reports-Verzeichnis
    const files = await fs.readdir(reportsDir);
    console.log('📋 Files in reports directory:', files);
    
    const reportFiles = files
      .filter(f => f.endsWith('.json') && f.startsWith('report-'))
      .sort()
      .reverse(); // Neueste zuerst
    
    if (reportFiles.length === 0) {
      console.log('📋 No report files found');
      return res.status(404).json({ 
        success: false,
        error: 'No analysis reports found',
        message: 'Run an analysis first'
      });
    }
    
    // Nimm den neuesten Report
    const latestReportFile = reportFiles[0];
    const latestReportPath = path.join(reportsDir, latestReportFile);
    
    console.log('📋 Loading latest report:', latestReportPath);
    const reportContent = await fs.readFile(latestReportPath, 'utf-8');
    const report = JSON.parse(reportContent);
    
    console.log('📋 Report loaded, metadata:', report.metadata);
    
    // Vereinfachte Version für Client-Display
    const simplifiedReport = {
      metadata: {
        generatedAt: report.metadata?.generatedAt,
        totalFiles: report.metadata?.totalFiles,
        analyzedFiles: report.metadata?.analyzedFiles
      },
      unusedFiles: report.unusedFiles?.slice(0, 50) || [],
      unusedExports: report.unusedExports?.slice(0, 100) || [],
      unusedImports: report.unusedImports?.slice(0, 100) || [],
      unusedFunctions: report.unusedFunctions?.slice(0, 50) || [],
      unusedVariables: report.unusedVariables?.slice(0, 50) || [],
      unusedClasses: report.unusedClasses?.slice(0, 20) || []
    };
    
    console.log('📋 Sending response with report');
    res.json({
      success: true,
      report: simplifiedReport,
      reportPath: latestReportPath,
      generatedAt: report.metadata?.generatedAt || new Date().toISOString()
    });
    
  } catch (error) {
    console.error('❌ Error loading latest analysis:', error);
    console.error(error.stack);
    res.status(500).json({
      success: false,
      error: error.message,
      stack: process.env.NODE_ENV === 'development' ? error.stack : undefined
    });
  }
}

async handleAnalysisList(req, res) {
  try {
    const reportsDir = path.join(this.cwd, '.deadcode', 'reports');
    
    try {
      await fs.access(reportsDir);
    } catch {
      return res.json({ success: true, reports: [] });
    }
    
    const files = await fs.readdir(reportsDir);
    const reportFiles = files
      .filter(f => f.endsWith('.json') && f !== 'latest.json')
      .sort()
      .reverse()
      .slice(0, 20); // Letzte 20 Reports
    
    const reports = [];
    
    for (const file of reportFiles) {
      try {
        const filePath = path.join(reportsDir, file);
        const content = await fs.readFile(filePath, 'utf-8');
        const report = JSON.parse(content);
        
        reports.push({
          name: file,
          path: filePath,
          generatedAt: report.metadata?.generatedAt || file.match(/\d+/)?.[0] || 'Unknown',
          stats: {
            files: report.metadata?.totalFiles || 0,
            unusedFiles: report.unusedFiles?.length || 0,
            unusedExports: report.unusedExports?.length || 0,
            unusedImports: report.unusedImports?.length || 0
          }
        });
      } catch (error) {
        // Beschädigte Reports überspringen
        console.warn(`Skipping invalid report ${file}:`, error.message);
      }
    }
    
    res.json({
      success: true,
      reports: reports,
      total: reports.length
    });
    
  } catch (error) {
    console.error('Error listing analysis reports:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
}

serializeAnalysisReport(report) {
  // Vereinfachte Version für Client-Display
  return {
    metadata: {
      generatedAt: report.metadata?.generatedAt,
      totalFiles: report.metadata?.totalFiles,
      analyzedFiles: report.metadata?.analyzedFiles
    },
    unusedFiles: report.unusedFiles?.slice(0, 50) || [],
    unusedExports: report.unusedExports?.slice(0, 100) || [],
    unusedImports: report.unusedImports?.slice(0, 100) || [],
    unusedFunctions: report.unusedFunctions?.slice(0, 50) || [],
    unusedVariables: report.unusedVariables?.slice(0, 50) || [],
    unusedClasses: report.unusedClasses?.slice(0, 20) || [],
    // Weitere Felder nach Bedarf
  };
}

  async handleTerminalCommand(req, res) {
  const { command, args = [] } = req.body;
  
  console.log(`Terminal command: ${command} ${args.join(' ')}`);
  
  try {
    // Einfache Befehlserkennung
    let output = '';
    let exitCode = 0;
    
    switch (command.toLowerCase()) {
      case 'ls':
        output = await this.cmdLs(args[0] || '.');
        break;
        
      case 'cat':
        if (args[0]) {
          output = await this.cmdCat(args[0]);
        } else {
          output = '❌ Usage: cat <file>';
          exitCode = 1;
        }
        break;
        
      case 'help':
        output = await this.cmdHelp();
        break;
        
      case 'tree':
        output = await this.cmdTree(args[0] || 'current');
        break;
        
      case 'stats':
        output = await this.cmdStats();
        break;
        
      case 'clear':
        output = 'Terminal cleared (client-side)';
        break;
        
      default:
        output = `❌ Unknown command: ${command}\nType 'help' for available commands`;
        exitCode = 1;
    }
    
    res.json({
      success: exitCode === 0,
      output,
      exitCode,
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
}

async handleFileList(req, res) {
  const { path: requestPath = '.' } = req.query;
  
  console.log(`File list request for path: "${requestPath}"`);
  
  try {
    // Pfad normalisieren und validieren
    let targetPath;
    
    if (requestPath === '.' || requestPath === '/' || requestPath === '') {
      targetPath = this.cwd;
    } else {
      // Resolve path relative to cwd - KORREKT mit path.resolve()
      targetPath = path.resolve(this.cwd, requestPath);
      
      // Sicherheitsprüfung: Pfad muss innerhalb des Projektverzeichnisses bleiben
      const relativePath = path.relative(this.cwd, targetPath);
      if (relativePath.startsWith('..') || path.isAbsolute(relativePath)) {
        return res.status(403).json({ 
          success: false,
          error: 'Access denied: Path outside project directory',
          requested: requestPath,
          resolved: targetPath
        });
      }
    }
    
    console.log(`Resolved path: ${targetPath} (from ${requestPath})`);
    
    // Prüfen ob Verzeichnis existiert
    try {
      await fs.access(targetPath);
    } catch (error) {
      return res.status(404).json({ 
        success: false,
        error: `Directory not found: ${requestPath}`,
        exists: false
      });
    }
    
    // Dateien auflisten
    const entries = await fs.readdir(targetPath, { withFileTypes: true });
    
    const items = [];
    
    for (const entry of entries) {
      // Versteckte Dateien überspringen (außer .gitignore, .env, etc.)
      if (entry.name.startsWith('.') && !this.isConfigFile(entry.name)) {
        continue;
      }
      
      try {
        const fullPath = path.join(targetPath, entry.name);
        const stats = await fs.stat(fullPath);
        const relativePath = path.relative(this.cwd, fullPath);
        
        const item = {
          name: entry.name,
          type: entry.isDirectory() ? 'directory' : 'file',
          path: relativePath,
          fullPath: fullPath,
          size: stats.size,
          modified: stats.mtime.toISOString(),
          created: stats.birthtime.toISOString(),
          permissions: this.getPermissionsString(stats.mode)
        };
        
        // Dateityp anhand der Erweiterung erkennen
        if (entry.isFile()) {
          const ext = path.extname(entry.name).toLowerCase();
          item.extension = ext;
          item.icon = this.getFileIcon(ext, entry.name);
        } else {
          item.icon = this.getDirectoryIcon(entry.name);
        }
        
        items.push(item);
      } catch (error) {
        // Fehler bei einzelnen Dateien ignorieren
        console.warn(`Could not stat ${entry.name}:`, error.message);
      }
    }
    
    // Sortieren: Verzeichnisse zuerst, dann Dateien, alphabetisch
    items.sort((a, b) => {
      if (a.type === 'directory' && b.type !== 'directory') return -1;
      if (a.type !== 'directory' && b.type === 'directory') return 1;
      return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
    });
    
    // Berechne Statistiken
    const directories = items.filter(item => item.type === 'directory').length;
    const files = items.length - directories;
    const totalSize = items.reduce((sum, item) => sum + item.size, 0);
    
    res.json({
      success: true,
      path: requestPath,
      currentDir: targetPath,
      relativePath: path.relative(this.cwd, targetPath) || '.',
      items: items,
      stats: {
        total: items.length,
        directories,
        files,
        totalSize
      },
      parentPath: requestPath === '.' || requestPath === '/' ? null : path.dirname(requestPath) || '.'
    });
    
  } catch (error) {
    console.error('Error in handleFileList:', error);
    res.status(500).json({ 
      success: false,
      error: error.message,
      stack: process.env.NODE_ENV === 'development' ? error.stack : undefined
    });
  }
}

// Neue Hilfsmethoden:
isConfigFile(filename) {
  const configFiles = [
    '.gitignore', '.env', '.env.local', '.env.development',
    '.eslintrc', '.eslintrc.js', '.eslintrc.json',
    '.prettierrc', '.prettierrc.js', '.prettierrc.json',
    'package.json', 'package-lock.json', 'yarn.lock',
    'tsconfig.json', 'jsconfig.json'
  ];
  return configFiles.includes(filename);
}

getFileIcon(extension, filename) {
  const icons = {
    '.js': '📄',
    '.jsx': '⚛️',
    '.ts': '📘',
    '.tsx': '⚛️📘',
    '.json': '📋',
    '.html': '🌐',
    '.css': '🎨',
    '.scss': '🎨',
    '.less': '🎨',
    '.md': '📖',
    '.txt': '📝',
    '.yml': '⚙️',
    '.yaml': '⚙️',
    '.xml': '📋',
    '.svg': '🖼️',
    '.png': '🖼️',
    '.jpg': '🖼️',
    '.jpeg': '🖼️',
    '.gif': '🖼️',
    '.ico': '🖼️'
  };
  
  // Test-Dateien erkennen
  if (filename.includes('.test.') || filename.includes('.spec.')) {
    return '🧪';
  }
  
  return icons[extension] || '📄';
}

getDirectoryIcon(dirname) {
  const iconMap = {
    'src': '📁',
    'lib': '📚',
    'public': '🌐',
    'assets': '🖼️',
    'images': '🖼️',
    'styles': '🎨',
    'components': '🧩',
    'pages': '📄',
    'utils': '🔧',
    'helpers': '🔧',
    'hooks': '🎣',
    'contexts': '🏛️',
    'services': '⚙️',
    'api': '🌐',
    'routes': '🛣️',
    'config': '⚙️',
    'tests': '🧪',
    '__tests__': '🧪',
    'node_modules': '📦',
    '.git': '🔧',
    '.github': '🐙'
  };
  
  return iconMap[dirname] || '📁';
}

async handleFilePreview(req, res) {
  const { file } = req.query;
  
  if (!file) {
    return res.status(400).json({ error: 'File parameter required' });
  }
  
  try {
    const filePath = path.resolve(this.cwd, file);
    
    // Sicherheitsprüfung
    const relative = path.relative(this.cwd, filePath);
    if (relative.startsWith('..') || path.isAbsolute(relative)) {
      return res.status(403).json({ error: 'Access denied' });
    }
    
    await fs.access(filePath);
    const stats = await fs.stat(filePath);
    
    // Max 1MB für Vorschau
    if (stats.size > 1024 * 1024) {
      return res.json({
        exists: true,
        path: file,
        size: stats.size,
        truncated: true,
        content: '// File too large for preview (>1MB)',
        lines: 1
      });
    }
    
    const content = await fs.readFile(filePath, 'utf-8');
    const lines = content.split('\n').length;
    
    res.json({
      exists: true,
      path: file,
      size: stats.size,
      content: content,
      lines: lines
    });
    
  } catch (error) {
    res.status(404).json({ 
      exists: false,
      error: error.message 
    });
  }
}

async handleGetConfig(req, res) {
  res.json(this.config);
}

async handleUpdateConfig(req, res) {
  try {
    const updates = req.body;
    
    // Validiere und merge Updates
    Object.keys(updates).forEach(key => {
      if (key in this.config) {
        if (typeof updates[key] === 'object' && this.config[key] !== null) {
          // Tiefe Merge für Objekte
          this.config[key] = { ...this.config[key], ...updates[key] };
        } else {
          this.config[key] = updates[key];
        }
      }
    });
    
    res.json({ 
      success: true, 
      config: this.config,
      message: 'Configuration updated'
    });
    
  } catch (error) {
    res.status(500).json({ 
      success: false, 
      error: error.message 
    });
  }
}

// Hilfsmethoden für Terminal-Befehle
async cmdLs(targetPath = '.') {
  const fullPath = path.resolve(this.cwd, targetPath);
  
  try {
    const entries = await fs.readdir(fullPath, { withFileTypes: true });
    
    const files = [];
    const dirs = [];
    
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      
      try {
        const stats = await fs.stat(path.join(fullPath, entry.name));
        
        if (entry.isDirectory()) {
          dirs.push({
            name: entry.name,
            type: 'dir',
            size: stats.size
          });
        } else {
          files.push({
            name: entry.name,
            type: 'file',
            size: stats.size,
            modified: stats.mtime.toISOString().split('T')[0]
          });
        }
      } catch (error) {
        // Überspringen
      }
    }
    
    // Sortieren
    dirs.sort((a, b) => a.name.localeCompare(b.name));
    files.sort((a, b) => a.name.localeCompare(b.name));
    
    let output = `📁 Directory: ${targetPath}\n\n`;
    
    if (dirs.length > 0) {
      output += '📂 Directories:\n';
      dirs.forEach(d => {
        output += `  ${d.name.padEnd(30)} ${this.formatBytes(d.size)}\n`;
      });
      output += '\n';
    }
    
    if (files.length > 0) {
      output += '📄 Files:\n';
      files.forEach(f => {
        output += `  ${f.name.padEnd(30)} ${this.formatBytes(f.size).padStart(10)} ${f.modified}\n`;
      });
    }
    
    output += `\nTotal: ${dirs.length} directories, ${files.length} files`;
    
    return output;
    
  } catch (error) {
    return `❌ Error: ${error.message}`;
  }
}

async cmdCat(filePath) {
  try {
    const fullPath = path.resolve(this.cwd, filePath);
    const content = await fs.readFile(fullPath, 'utf-8');
    
    // Nur erste 100 Zeilen für Terminal zeigen
    const lines = content.split('\n');
    const preview = lines.slice(0, 100).join('\n');
    
    let output = `📄 ${filePath} (${lines.length} lines)\n`;
    output += '─'.repeat(50) + '\n';
    output += preview;
    
    if (lines.length > 100) {
      output += `\n... (${lines.length - 100} more lines truncated)`;
    }
    
    return output;
    
  } catch (error) {
    return `❌ Error reading file: ${error.message}`;
  }
}

async cmdHelp() {
  return `
🧹 DeadCode Terminal - Available Commands:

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
  help              - Show this help
  clear             - Clear terminal
  exit / quit       - Shutdown server

💡 TIPS:
  - Use Tab for autocomplete
  - Use ↑/↓ for command history
  - Add --help to any command for details
  `.trim();
}

async cmdTree(type = 'current') {
  try {
    const files = await this.scanProjectFiles();
    const filePaths = files.map(f => path.relative(this.cwd, f));
    
    const TreeUtils = require('../lib/tree-utils');
    const tree = TreeUtils.createTreeFromCurrentStructure(this.cwd, filePaths);
    const ascii = TreeUtils.formatTreeToAscii(tree, true);
    
    return `${type.toUpperCase()} TREE STRUCTURE:\n${ascii}`;
    
  } catch (error) {
    return `❌ Error generating tree: ${error.message}`;
  }
}

async cmdStats() {
  try {
    const files = await this.scanProjectFiles();
    const stats = await this.calculateProjectStats();
    
    let output = '\n📊 PROJECT STATISTICS:\n';
    output += '─'.repeat(40) + '\n';
    output += `  Path: ${this.cwd}\n`;
    output += `  Files: ${files.length}\n`;
    output += `  Size: ${this.formatBytes(stats.totalSize)}\n\n`;
    
    output += '  Languages:\n';
    Object.entries(stats.languages).forEach(([ext, count]) => {
      const percentage = ((count / files.length) * 100).toFixed(1);
      output += `    ${ext}: ${count} (${percentage}%)\n`;
    });
    
    return output;
    
  } catch (error) {
    return `❌ Error loading stats: ${error.message}`;
  }
}

getPermissionsString(mode) {
  const permissions = [
    (mode & 0o400) ? 'r' : '-',
    (mode & 0o200) ? 'w' : '-',
    (mode & 0o100) ? 'x' : '-',
    (mode & 0o040) ? 'r' : '-',
    (mode & 0o020) ? 'w' : '-',
    (mode & 0o010) ? 'x' : '-',
    (mode & 0o004) ? 'r' : '-',
    (mode & 0o002) ? 'w' : '-',
    (mode & 0o001) ? 'x' : '-'
  ].join('');
  
  return permissions;
}

  async handleStatus(req, res) {
  const memoryUsage = process.memoryUsage ? process.memoryUsage() : { heapUsed: 0, heapTotal: 0 };
  
  res.json({
    status: 'online',
    timestamp: new Date().toISOString(),
    uptime: process.uptime ? process.uptime() : 0,
    sessions: this.sessions.size,
    tasks: this.activeTasks.size,
    cwd: this.cwd,
    port: this.port,
    memory: {
      heapUsed: memoryUsage.heapUsed,
      heapTotal: memoryUsage.heapTotal,
      rss: memoryUsage.rss || 0
    },
    config: {
      extensions: this.config.extensions,
      maxFileSize: this.config.maxFileSize
    }
  });
}

  async handleProjectInfo(req, res) {
    try {
      const files = await this.scanProjectFiles();
      const stats = await this.calculateProjectStats();
      
      res.json({
        path: this.cwd,
        files: files.length,
        size: stats.totalSize,
        languages: stats.languages,
        structure: await this.getQuickStructure()
      });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  async handleAnalyze(req, res) {
    console.log("START...")
    const sessionId = `analysis-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    const task = {
      id: sessionId,
      type: 'analysis',
      status: 'starting',
      progress: 0,
      logs: [],
      startedAt: new Date().toISOString(),
      result: null
    };
    
    this.activeTasks.set(sessionId, task);
    
    // Starte Analyse asynchron
    this.runAnalysis(sessionId, task).catch(error => {
      task.status = 'error';
      task.error = error.message;
      task.finishedAt = new Date().toISOString();
    });
    
    res.json({ sessionId, status: 'started' });
  }

  async runAnalysis(sessionId, task) {
    try {
      task.status = 'detecting_entries';
      task.progress = 10;
      this.addLog(sessionId, '🔍 Detecting entry points...');
      
      const analyzer = new Analyzer(this.config);
      const entryPoints = await analyzer.detectEntryPoints(this.cwd);
      
      this.addLog(sessionId, `📁 Found ${entryPoints.length} entry points: ${entryPoints.join(', ')}`);
      task.status = 'analyzing';
      task.progress = 30;
      
      const report = await analyzer.analyze(this.cwd, entryPoints);
      
      // Speichere Report
      const reporter = new Reporter(this.cwd);
      const reportPath = await reporter.saveReport(report, `report-${Date.now()}.json`);
      
      task.result = {
        report: this.serializeReport(report),
        reportPath,
        summary: this.generateAnalysisSummary(report)
      };
      
      task.status = 'completed';
      task.progress = 100;
      task.finishedAt = new Date().toISOString();
      
      this.addLog(sessionId, '✅ Analysis completed!');
      this.addLog(sessionId, `📊 Results: ${report.unusedFiles.length} unused files, ${report.unusedExports.length} unused exports`);
      
    } catch (error) {
      task.status = 'error';
      task.error = error.message;
      this.addLog(sessionId, `❌ Analysis failed: ${error.message}`);
    }
  }

  addLog(sessionId, message) {
    const task = this.activeTasks.get(sessionId);
    if (task) {
      const timestamp = new Date().toISOString().split('T')[1].split('.')[0];
      task.logs.push(`[${timestamp}] ${message}`);
      
      // Halte Logs auf 1000 Einträge beschränkt
      if (task.logs.length > 1000) {
        task.logs = task.logs.slice(-1000);
      }
    }
  }

  async handleAnalysisStatus(req, res) {
    const { id } = req.params;
    const task = this.activeTasks.get(id);
    console.log(task)
    
    if (!task) {
      return res.status(404).json({ error: 'Analysis not found' });
    }
    
    res.json({
      id: task.id,
      type: task.type,
      status: task.status,
      progress: task.progress,
      logs: task.logs.slice(-50), // Letzte 50 Logs
      result: task.result,
      startedAt: task.startedAt,
      finishedAt: task.finishedAt
    });
  }

  async handleStructureAnalyze(req, res) {
    const sessionId = `structure-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    
    const task = {
      id: sessionId,
      type: 'structure',
      status: 'starting',
      progress: 0,
      logs: [],
      startedAt: new Date().toISOString(),
      result: null
    };
    
    this.activeTasks.set(sessionId, task);
    
    // Asynchrone Strukturanalyse
    this.runStructureAnalysis(sessionId, task).catch(error => {
      task.status = 'error';
      task.error = error.message;
    });
    
    res.json({ sessionId, status: 'started' });
  }

  async runStructureAnalysis(sessionId, task) {
    try {
      task.status = 'analyzing_structure';
      task.progress = 20;
      this.addLog(sessionId, '🏗️  Analyzing repository structure...');
      
      const optimizer = new StructureOptimizer(this.cwd, this.config);
      const reporter = new StructureReporter(this.cwd);
      
      const report = await optimizer.analyze();
      const currentPaths = await this.getCurrentFilePaths();
      
      // Generiere Visualisierungen
      const currentTree = TreeUtils.createTreeFromCurrentStructure(this.cwd, currentPaths);
      const currentTreeASCII = TreeUtils.formatTreeToAscii(currentTree, true);
      
      let proposedTreeASCII = null;
      if (report.fileMappings && report.fileMappings.length > 0) {
        const proposedTree = TreeUtils.createTreeFromProposedStructure(
          this.cwd,
          currentPaths,
          report.fileMappings
        );
        proposedTreeASCII = TreeUtils.formatTreeToAscii(proposedTree, true);
      }
      
      // Problematic directories finden
      const problems = reporter.findProblematicDirectories(currentTree);
      
      task.result = {
        report: this.serializeReport(report),
        currentTree: currentTreeASCII,
        proposedTree: proposedTreeASCII,
        problems: problems,
        mappings: report.fileMappings || [],
        summary: this.generateStructureSummary(report)
      };
      
      task.status = 'completed';
      task.progress = 100;
      task.finishedAt = new Date().toISOString();
      
      this.addLog(sessionId, '✨ Structure analysis completed!');
      this.addLog(sessionId, `📊 Found ${report.problems?.length || 0} structural problems`);
      
    } catch (error) {
      task.status = 'error';
      task.error = error.message;
      this.addLog(sessionId, `❌ Structure analysis failed: ${error.message}`);
    }
  }

  async handleCurrentTree(req, res) {
    try {
      const currentPaths = await this.getCurrentFilePaths();
      const tree = TreeUtils.createTreeFromCurrentStructure(this.cwd, currentPaths);
      const ascii = TreeUtils.formatTreeToAscii(tree, true);
      
      res.json({
        tree: this.serializeTree(tree),
        ascii: ascii,
        stats: this.calculateTreeStats(tree)
      });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  async handleProposedTree(req, res) {
    try {
      // Lade den neuesten Struktur-Report
      const reporter = new StructureReporter(this.cwd);
      const reportsDir = reporter.reportsDir;
      
      let latestReport = null;
      try {
        const latestPath = path.join(reportsDir, 'latest.json');
        await fs.access(latestPath);
        const content = await fs.readFile(latestPath, 'utf-8');
        latestReport = JSON.parse(content);
      } catch (error) {
        return res.status(404).json({ error: 'No structure analysis found. Run analysis first.' });
      }
      
      const currentPaths = await this.getCurrentFilePaths();
      const proposedTree = TreeUtils.createTreeFromProposedStructure(
        this.cwd,
        currentPaths,
        latestReport.fileMappings || []
      );
      
      const ascii = TreeUtils.formatTreeToAscii(proposedTree, true);
      
      res.json({
        tree: this.serializeTree(proposedTree),
        ascii: ascii,
        stats: this.calculateTreeStats(proposedTree),
        mappings: latestReport.fileMappings || []
      });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  async handleCleanDryRun(req, res) {
    const sessionId = `clean-dryrun-${Date.now()}`;
    
    const task = {
      id: sessionId,
      type: 'clean_dryrun',
      status: 'starting',
      progress: 0,
      logs: [],
      startedAt: new Date().toISOString(),
      result: null
    };
    
    this.activeTasks.set(sessionId, task);
    
    this.runCleanDryRun(sessionId, task).catch(error => {
      task.status = 'error';
      task.error = error.message;
    });
    
    res.json({ sessionId, status: 'started' });
  }

  async runCleanDryRun(sessionId, task) {
    try {
      task.status = 'loading_report';
      task.progress = 10;
      this.addLog(sessionId, '📋 Loading latest analysis report...');
      
      const reporter = new Reporter(this.cwd);
      const latestReportPath = await reporter.getLatestReport();
      
      if (!latestReportPath) {
        throw new Error('No analysis report found. Run analysis first.');
      }
      
      const report = await reporter.loadReport(latestReportPath);
      
      task.status = 'simulating_cleanup';
      task.progress = 30;
      this.addLog(sessionId, '🧹 Simulating cleanup (dry run)...');
      
      const cleaner = new Cleaner(this.config);
      const result = await cleaner.clean(report, this.cwd, {
        dryRun: true,
        interactive: false,
        yes: true
      });
      
      task.result = {
        dryRun: true,
        fileRemovals: result.fileRemovals,
        itemsRemoved: result.itemsRemoved,
        totalSizeReduction: result.totalSizeReduction,
        changedFiles: result.changedFiles,
        wouldBeRemoved: this.getFilesToRemove(report)
      };
      
      task.status = 'completed';
      task.progress = 100;
      task.finishedAt = new Date().toISOString();
      
      this.addLog(sessionId, '✅ Dry run completed!');
      this.addLog(sessionId, `📊 Would remove ${result.fileRemovals} files and ${result.itemsRemoved.total} items`);
      
    } catch (error) {
      task.status = 'error';
      task.error = error.message;
      this.addLog(sessionId, `❌ Dry run failed: ${error.message}`);
    }
  }

  async handleCleanApply(req, res) {
    const sessionId = `clean-apply-${Date.now()}`;
    
    const task = {
      id: sessionId,
      type: 'clean_apply',
      status: 'starting',
      progress: 0,
      logs: [],
      startedAt: new Date().toISOString(),
      result: null
    };
    
    this.activeTasks.set(sessionId, task);
    
    this.runCleanApply(sessionId, task).catch(error => {
      task.status = 'error';
      task.error = error.message;
    });
    
    res.json({ sessionId, status: 'started' });
  }

  async runCleanApply(sessionId, task) {
    try {
      task.status = 'loading_report';
      task.progress = 10;
      this.addLog(sessionId, '📋 Loading latest analysis report...');
      
      const reporter = new Reporter(this.cwd);
      const latestReportPath = await reporter.getLatestReport();
      
      if (!latestReportPath) {
        throw new Error('No analysis report found. Run analysis first.');
      }
      
      const report = await reporter.loadReport(latestReportPath);
      
      task.status = 'creating_backup';
      task.progress = 20;
      this.addLog(sessionId, '💾 Creating backup...');
      
      const cleaner = new Cleaner(this.config);
      const result = await cleaner.clean(report, this.cwd, {
        dryRun: false,
        interactive: false,
        yes: true
      });
      
      task.result = {
        dryRun: false,
        fileRemovals: result.fileRemovals,
        itemsRemoved: result.itemsRemoved,
        totalSizeReduction: result.totalSizeReduction,
        changedFiles: result.changedFiles,
        backupPath: result.backupPath,
        actualChanges: this.getActualChanges(result)
      };
      
      task.status = 'completed';
      task.progress = 100;
      task.finishedAt = new Date().toISOString();
      
      this.addLog(sessionId, '✅ Cleanup completed successfully!');
      this.addLog(sessionId, `🗑️  Removed ${result.fileRemovals} files and ${result.itemsRemoved.total} items`);
      
    } catch (error) {
      task.status = 'error';
      task.error = error.message;
      this.addLog(sessionId, `❌ Cleanup failed: ${error.message}`);
    }
  }

  async handleStream(req, res) {
    const { sessionId } = req.params;
    const task = this.activeTasks.get(sessionId);
    
    if (!task) {
      return res.status(404).json({ error: 'Session not found' });
    }
    
    // SSE (Server-Sent Events) für Echtzeit-Streaming
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    
    // Sende initialen Status
    res.write(`data: ${JSON.stringify({ type: 'status', data: task.status })}\n\n`);
    
    // Sende alle vorhandenen Logs
    task.logs.forEach(log => {
      res.write(`data: ${JSON.stringify({ type: 'log', data: log })}\n\n`);
    });
    
    // Interval für Updates
    const interval = setInterval(() => {
      if (!task) {
        clearInterval(interval);
        res.write(`data: ${JSON.stringify({ type: 'error', data: 'Session ended' })}\n\n`);
        res.end();
        return;
      }
      
      res.write(`data: ${JSON.stringify({ 
        type: 'progress', 
        data: { 
          status: task.status, 
          progress: task.progress,
          logs: task.logs.slice(-5) // Nur die letzten 5 Logs
        }
      })}\n\n`);
      
      if (task.status === 'completed' || task.status === 'error') {
        clearInterval(interval);
        res.write(`data: ${JSON.stringify({ 
          type: 'complete', 
          data: { 
            status: task.status,
            result: task.result,
            error: task.error
          }
        })}\n\n`);
        res.end();
      }
    }, 1000);
    
    // Cleanup bei Verbindungsabbruch
    req.on('close', () => {
      clearInterval(interval);
    });
  }

  async handleShutdown(req, res) {
    this.addLog('system', '🛑 Shutdown requested via API');
    
    res.json({ 
      status: 'shutting_down',
      message: 'Server will shut down in 2 seconds'
    });
    
    // Graceful shutdown
    setTimeout(() => {
      console.log(chalk.yellow('🛑 Shutting down Terminal UI server...'));
      if (this.server) {
        this.server.close(() => {
          console.log(chalk.green('✅ Terminal UI server stopped'));
          process.exit(0);
        });
      } else {
        process.exit(0);
      }
    }, 2000);
  }

  // Hilfsmethoden
  async scanProjectFiles() {
    const { glob } = require('glob');
    const patterns = ['**/*.js', '**/*.jsx', '**/*.ts', '**/*.tsx'];
    const ignore = this.config.ignorePatterns;
    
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

  async calculateProjectStats() {
    const files = await this.scanProjectFiles();
    let totalSize = 0;
    const languages = {};
    
    for (const file of files) {
      try {
        const stats = await fs.stat(file);
        totalSize += stats.size;
        
        const ext = path.extname(file).toLowerCase();
        languages[ext] = (languages[ext] || 0) + 1;
      } catch (error) {
        // Ignore
      }
    }
    
    return { totalSize, languages, fileCount: files.length };
  }

  async getCurrentFilePaths() {
    const files = await this.scanProjectFiles();
    return files.map(f => path.relative(this.cwd, f));
  }

  async getQuickStructure() {
    const files = await this.getCurrentFilePaths();
    const tree = TreeUtils.createTreeFromCurrentStructure(this.cwd, files);
    const stats = this.calculateTreeStats(tree);
    
    return {
      depth: stats.maxDepth,
      directories: stats.directories,
      files: stats.files,
      avgFilesPerDir: stats.avgFilesPerDir
    };
  }

  calculateTreeStats(tree) {
    let directories = 0;
    let files = 0;
    let maxDepth = 0;
    let totalFilesInDirs = 0;
    let dirsWithFiles = 0;
    
    const traverse = (node, depth = 0) => {
      if (depth > maxDepth) maxDepth = depth;
      
      if (node.type === 'directory') {
        directories++;
        
        if (node.children) {
          const children = Object.values(node.children);
          const fileCount = children.filter(c => c.type === 'file').length;
          
          if (fileCount > 0) {
            totalFilesInDirs += fileCount;
            dirsWithFiles++;
          }
          
          children.forEach(child => traverse(child, depth + 1));
        }
      } else {
        files++;
      }
    };
    
    traverse(tree);
    
    return {
      directories,
      files,
      maxDepth,
      avgFilesPerDir: dirsWithFiles > 0 ? totalFilesInDirs / dirsWithFiles : 0
    };
  }

  serializeTree(tree) {
    // Konvertiere Baum zu serialisierbarem Format
    const serializeNode = (node) => {
      const serialized = {
        name: node.name,
        type: node.type,
        fullPath: node.fullPath || ''
      };
      
      if (node.children && Object.keys(node.children).length > 0) {
        serialized.children = {};
        for (const [childName, childNode] of Object.entries(node.children)) {
          serialized.children[childName] = serializeNode(childNode);
        }
      }
      
      return serialized;
    };
    
    return serializeNode(tree);
  }

  serializeReport(report) {
    // Reduziere Größe für API-Response
    const serialized = { ...report };
    
    // Entferne große Datenstrukturen oder kürze sie
    if (serialized.unusedFiles && serialized.unusedFiles.length > 50) {
      serialized.unusedFiles = serialized.unusedFiles.slice(0, 50);
      serialized.unusedFilesTruncated = true;
    }
    
    if (serialized.unusedExports && serialized.unusedExports.length > 100) {
      serialized.unusedExports = serialized.unusedExports.slice(0, 100);
      serialized.unusedExportsTruncated = true;
    }
    
    return serialized;
  }

  generateAnalysisSummary(report) {
    return {
      totalFiles: report.metadata?.totalFiles || 0,
      unusedFiles: report.unusedFiles?.length || 0,
      unusedExports: report.unusedExports?.length || 0,
      unusedImports: report.unusedImports?.length || 0,
      unusedFunctions: report.unusedFunctions?.length || 0,
      unusedVariables: report.unusedVariables?.length || 0,
      healthScore: this.calculateHealthScore(report)
    };
  }

  generateStructureSummary(report) {
    return {
      problemsFound: report.metadata?.problemsFound || 0,
      filesToMove: report.metadata?.filesToMove || 0,
      clustersDetected: report.metadata?.clustersDetected || 0,
      modularityScore: report.currentMetrics?.modularityScore || 0,
      averageDepth: report.currentMetrics?.averageImportDepth || 0
    };
  }

  calculateHealthScore(report) {
    const totalItems = 
      (report.unusedFiles?.length || 0) +
      (report.unusedExports?.length || 0) +
      (report.unusedImports?.length || 0) +
      (report.unusedFunctions?.length || 0) +
      (report.unusedVariables?.length || 0);
    
    const totalFiles = report.metadata?.totalFiles || 1;
    const ratio = totalItems / totalFiles;
    
    if (ratio < 0.01) return 95;
    if (ratio < 0.05) return 80;
    if (ratio < 0.1) return 60;
    if (ratio < 0.2) return 40;
    return 20;
  }

  getFilesToRemove(report) {
    return report.unusedFiles.map(file => ({
      path: file.path,
      size: file.size,
      reason: file.reason
    }));
  }

  getActualChanges(result) {
    return {
      filesRemoved: result.fileRemovals,
      itemsByType: result.itemsRemoved,
      sizeReduction: this.formatBytes(result.totalSizeReduction),
      changedFiles: result.changedFiles
    };
  }

  formatBytes(bytes) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  }

  async exportReport() {
    try {
        const response = await fetch(`${this.apiBase}/api/analyze/latest`);
        if (response.ok) {
            const data = await response.json();
            const blob = new Blob([JSON.stringify(data.report, null, 2)], { type: 'application/json' });
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `deadcode-report-${new Date().toISOString().split('T')[0]}.json`;
            document.body.appendChild(a);
            a.click();
            window.URL.revokeObjectURL(url);
            document.body.removeChild(a);
            this.printSuccess('Report exported successfully');
        } else {
            this.printError('No report available to export');
        }
    } catch (error) {
        this.printError(`Export failed: ${error.message}`);
    }
}

  async start(port = 0) {
    return new Promise((resolve, reject) => {
      this.server = this.app.listen(port, '127.0.0.1', () => {
        this.port = this.server.address().port;
        
        console.log(chalk.green('┌────────────────────────────────────────────┐'));
        console.log(chalk.green('│ 🖥️  DeadCode Terminal UI                    │'));
        console.log(chalk.green('│                                            │'));
        console.log(chalk.green(`│ 📂 Project: ${chalk.cyan(this.cwd.substring(0, 40).padEnd(40))} │`));
        console.log(chalk.green(`│ 🌐 Server:  ${chalk.cyan(`http://127.0.0.1:${this.port}`.padEnd(40))} │`));
        console.log(chalk.green('│                                            │'));
        console.log(chalk.green('│ Press Ctrl+C to stop the server           │'));
        console.log(chalk.green('└────────────────────────────────────────────┘\n'));
        
        console.log(chalk.gray('Starting up terminal interface...\n'));
        
        resolve(this.port);
      });
      
      this.server.on('error', reject);
    });
  }

  async stop() {
    if (this.server) {
      return new Promise((resolve) => {
        this.server.close(resolve);
      });
    }
  }
}

module.exports = { TerminalUIServer };