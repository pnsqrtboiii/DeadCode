// Neue Datei: lib/structure-reporter.js
const path = require('path');
const fs = require('fs').promises;
const chalk = require('chalk');
const boxen = require('boxen').default;
const Table = require('cli-table3');
const TreeUtils = require('./tree-utils');

class StructureReporter {
  constructor(cwd) {
    this.cwd = cwd;
    this.reportsDir = path.join(cwd, '.deadcode', 'structure-reports');
  }

  async saveStructureReport(report, filename = `structure-${Date.now()}.json`) {
    await this.ensureDirectories();
    
    const reportPath = path.join(this.reportsDir, filename);
    const reportData = {
      ...report,
      metadata: {
        ...report.metadata,
        savedAt: new Date().toISOString(),
        reportPath: path.relative(this.cwd, reportPath)
      }
    };
    
    await fs.writeFile(reportPath, JSON.stringify(reportData, null, 2), 'utf-8');
    
    // Symlink für latest.json
    const latestPath = path.join(this.reportsDir, 'latest.json');
    try {
      await fs.unlink(latestPath);
    } catch {}
    await fs.symlink(filename, latestPath);
    
    return reportPath;
  }

  async generateVisualTree(report) {
    let tree = '📁 Projekt-Struktur-Analyse\n';
    tree += '══════════════════════════\n\n';
    
    // Aktuelle Struktur
    tree += 'Aktuelle Struktur:\n';
    tree += this.formatFileTree(report.currentMetrics.fileDistribution);
    
    // Probleme
    if (report.problems.length > 0) {
      tree += '\n\nErkannte Probleme:\n';
      report.problems.forEach((problem, i) => {
        tree += `\n${i + 1}. [${problem.severity}] ${problem.type}\n`;
        tree += `   ${problem.description}\n`;
      });
    }
    
    // Vorgeschlagene Struktur
    if (report.proposedStructure.tree.features) {
      tree += '\n\nVorgeschlagene neue Struktur:\n';
      tree += this.formatProposedStructure(report.proposedStructure);
    }
    
    // File Mappings
    if (report.fileMappings.length > 0) {
      tree += '\n\nDatei-Verschiebungen:\n';
      report.fileMappings.slice(0, 10).forEach((mapping, i) => {
        tree += `\n${i + 1}. ${path.basename(mapping.current)}\n`;
        tree += `   📍 ${mapping.current}\n`;
        tree += `   →  ${mapping.proposed}\n`;
        tree += `   📝 ${mapping.reason}\n`;
      });
      
      if (report.fileMappings.length > 10) {
        tree += `\n... und ${report.fileMappings.length - 10} weitere`;
      }
    }
    
    return tree;
  }

  formatFileTree(distribution) {
    let tree = '';
    const sorted = Object.entries(distribution).sort((a, b) => b[1] - a[1]);
    
    sorted.forEach(([dir, count]) => {
      const width = Math.max(1, Math.round((count / Math.max(...sorted.map(d => d[1]))) * 20));
      const bar = '█'.repeat(width) + '░'.repeat(20 - width);
      tree += `  ${dir.padEnd(15)} ${bar} ${count}\n`;
    });
    
    return tree;
  }

  formatProposedStructure(structure) {
    let tree = 'src/\n';
    
    if (structure.tree.features) {
      tree += '└── features/\n';
      Object.entries(structure.tree.features).forEach(([feature, files], i) => {
        const isLast = i === Object.keys(structure.tree.features).length - 1;
        tree += `    ${isLast ? '└──' : '├──'} ${feature}/\n`;
        
        const fileNames = Object.keys(files);
        fileNames.slice(0, 3).forEach((fileName, j) => {
          const isFileLast = j === fileNames.length - 1 && j < 2;
          const prefix = isLast ? '    ' : '│   ';
          tree += `    ${prefix}${isFileLast ? '└──' : '├──'} ${fileName}\n`;
        });
        
        if (fileNames.length > 3) {
          const prefix = isLast ? '    ' : '│   ';
          tree += `    ${prefix}└── ... +${fileNames.length - 3} mehr\n`;
        }
      });
    }
    
    return tree;
  }

  async saveVisualReport(report, filename = 'structure-tree.txt') {
    const visualTree = this.generateVisualTree(report);
    const reportPath = path.join(this.reportsDir, filename);
    
    await fs.writeFile(reportPath, visualTree, 'utf-8');
    return reportPath;
  }

  displayInteractiveReport(report) {
    const header = boxen(
      chalk.cyan.bold('🏗️  Repository-Struktur-Analyse') +
      '\n' + chalk.gray('Optimierung basierend auf Import-Beziehungen'),
      {
        padding: 1,
        margin: 1,
        borderStyle: 'round',
        borderColor: 'cyan'
      }
    );
    
    console.log(header);
    
    // Metriken
    const metricsTable = new Table({
      head: [
        chalk.cyan('Metrik'),
        chalk.cyan('Wert'),
        chalk.cyan('Status')
      ],
      colWidths: [25, 15, 20]
    });
    
    const modularity = parseFloat(report.currentMetrics.modularityScore);
    
    metricsTable.push(
      ['Dateien', report.metadata.totalFiles, this.formatFileCount(report.metadata.totalFiles)],
      ['Cluster', report.metadata.clustersDetected, this.formatClusterCount(report.metadata.clustersDetected)],
      ['Probleme', report.metadata.problemsFound, this.formatProblemCount(report.metadata.problemsFound)],
      ['Zu verschieben', report.metadata.filesToMove, this.formatMoveCount(report.metadata.filesToMove)],
      ['Modularität', modularity.toFixed(2), this.formatModularity(modularity)],
      ['Import-Tiefe', report.currentMetrics.averageImportDepth, this.formatDepth(report.currentMetrics.averageImportDepth)]
    );
    
    console.log(metricsTable.toString());
    
    // Top Probleme
    if (report.problems.length > 0) {
      console.log(chalk.yellow.bold('\n⚠️  Top-Strukturprobleme:'));
      
      const topProblems = report.problems
        .sort((a, b) => this.severityToNumber(b.severity) - this.severityToNumber(a.severity))
        .slice(0, 3);
      
      topProblems.forEach((problem, i) => {
        const icon = problem.severity === 'HIGH' ? '🔴' : 
                    problem.severity === 'MEDIUM' ? '🟡' : '🔵';
        
        console.log(chalk.yellow(`\n  ${i + 1}. ${icon} ${problem.type}`));
        console.log(chalk.gray(`     ${problem.description}`));
        
        if (problem.files && problem.files.length > 0) {
          const sample = problem.files.slice(0, 2).map(f => path.basename(f)).join(', ');
          const extra = problem.files.length > 2 ? ` +${problem.files.length - 2} mehr` : '';
          console.log(chalk.gray(`     Dateien: ${sample}${extra}`));
        }
      });
    }
    
    // Vorgeschlagene Änderungen
    if (report.fileMappings.length > 0) {
      console.log(chalk.green.bold('\n✨ Vorgeschlagene Optimierungen:'));
      
      const featureMappings = report.fileMappings.filter(m => 
        m.proposed.includes('features/')
      );
      
      if (featureMappings.length > 0) {
        const features = new Set();
        featureMappings.forEach(m => {
          const match = m.proposed.match(/features\/([^\/]+)/);
          if (match) features.add(match[1]);
        });
        
        console.log(chalk.gray(`  Neue Feature-Ordner: ${Array.from(features).join(', ')}`));
      }
      
      console.log(chalk.gray(`  Insgesamt ${report.fileMappings.length} Dateiverschiebungen vorgeschlagen`));
    }
  }

  severityToNumber(severity) {
    switch (severity) {
      case 'CRITICAL': return 4;
      case 'HIGH': return 3;
      case 'MEDIUM': return 2;
      case 'LOW': return 1;
      default: return 0;
    }
  }

  formatFileCount(count) {
    if (count < 50) return chalk.green('Klein');
    if (count < 200) return chalk.yellow('Mittel');
    return chalk.red('Groß');
  }

  formatClusterCount(count) {
    if (count === 0) return chalk.yellow('Keine');
    if (count < 5) return chalk.green('Gut');
    if (count < 10) return chalk.yellow('Viele');
    return chalk.cyan('Sehr viele');
  }

  formatProblemCount(count) {
    if (count === 0) return chalk.green('✅ Sauber');
    if (count < 5) return chalk.yellow('⚠️  Wenige');
    return chalk.red(`❌ ${count} Probleme`);
  }

  formatMoveCount(count) {
    if (count === 0) return chalk.gray('Keine');
    if (count < 10) return chalk.yellow(`${count} Dateien`);
    return chalk.red(`${count} Dateien`);
  }

  formatModularity(score) {
    if (score > 0.7) return chalk.green('Hoch');
    if (score > 0.5) return chalk.yellow('Mittel');
    return chalk.red('Niedrig');
  }

  formatDepth(depth) {
    const num = parseFloat(depth);
    if (num < 2) return chalk.green('Flach');
    if (num < 3) return chalk.yellow('Mittel');
    return chalk.red('Tief');
  }

  async ensureDirectories() {
    await fs.mkdir(this.reportsDir, { recursive: true });
  }

  /**
   * Generiere eine visuelle Baumdarstellung der aktuellen und vorgeschlagenen Struktur
   * @param {Object} report - Strukturbericht
   * @param {Array} currentPaths - Aktuelle Dateipfade
   * @param {Array} proposedPaths - Vorgeschlagene Dateipfade
   * @returns {string} Formatierte Baumdarstellung
   */
  generateTreeVisualization(report, currentPaths, proposedPaths) {
    let visualization = '';
    
    // Aktuelle Struktur
    const currentTree = TreeUtils.createTreeFromCurrentStructure(this.cwd, currentPaths);
    visualization += chalk.cyan.bold('🌳 Current File Structure:\n');
    visualization += chalk.gray('────────────────────────────────\n');
    visualization += TreeUtils.formatHierarchy(currentTree, {
      showFiles: true,
      showIcons: true,
      maxDepth: 4
    });
    visualization += '\n\n';
    
    // Vorgeschlagene Struktur
    if (proposedPaths && report.fileMappings && report.fileMappings.length > 0) {
      const changedPaths = new Set(report.fileMappings.map(m => m.proposed));
      const proposedTree = TreeUtils.createTreeFromProposedStructure(
        this.cwd, 
        currentPaths, 
        report.fileMappings
      );
      
      visualization += chalk.green.bold('✨ Proposed File Structure:\n');
      visualization += chalk.gray('─────────────────────────────────\n');
      visualization += TreeUtils.formatHierarchy(proposedTree, {
        showFiles: true,
        showIcons: true,
        maxDepth: 4,
        highlightChanges: true,
        changedPaths: changedPaths
      });
      visualization += '\n\n';
      
      // Legende
      visualization += chalk.yellow.bold('📋 Legend:\n');
      visualization += '  🔄  File will be moved\n';
      visualization += '  📁  Directory\n';
      visualization += '  📄  JavaScript/TypeScript file\n';
      visualization += '  🎨  CSS/Styles file\n';
      visualization += '  🧪  Test file\n';
      visualization += '  🖼️  Image/Asset file\n';
    }
    
    return visualization;
  }

  /**
   * Erstelle eine detaillierte Baumansicht für ein bestimmtes Verzeichnis
   * @param {Object} tree - Baumstruktur
   * @param {string} rootPath - Wurzelpfad für die Anzeige
   * @returns {string} Detaillierte Baumansicht
   */
  generateDetailedTreeView(tree, rootPath = 'src') {
    // Finde das Wurzelverzeichnis
    let rootNode = tree;
    if (rootPath && rootPath !== '.') {
      const parts = rootPath.split('/').filter(p => p);
      rootNode = parts.reduce((node, part) => {
        return node && node.children ? node.children[part] : null;
      }, tree);
    }
    
    if (!rootNode) {
      return chalk.yellow(`Directory "${rootPath}" not found in structure.`);
    }
    
    let view = chalk.cyan.bold(`📁 ${rootPath}/\n`);
    view += chalk.gray('─'.repeat(50)) + '\n';
    
    // Zähle Dateien und Verzeichnisse
    let fileCount = 0;
    let dirCount = 0;
    
    const countItems = (node) => {
      if (node.type === 'file') {
        fileCount++;
      } else if (node.type === 'directory' && node.children) {
        dirCount++;
        Object.values(node.children).forEach(countItems);
      }
    };
    
    countItems(rootNode);
    
    view += chalk.gray(`${dirCount} directories, ${fileCount} files\n\n`);
    
    // Generiere Baumansicht
    view += TreeUtils.formatTreeToDetailed(rootNode);
    
    return view;
  }

  /**
   * Zeige eine vergleichende Baumansicht
   * @param {Object} oldTree - Alter Baum
   * @param {Object} newTree - Neuer Baum
   * @returns {string} Vergleichsansicht
   */
  generateTreeComparison(oldTree, newTree) {
    return TreeUtils.formatTreeComparison(oldTree, newTree);
  }

  /**
   * Generiere einen kompakten Baum für den Bericht
   * @param {Object} tree - Baumstruktur
   * @param {string} title - Titel für den Baum
   * @returns {string} Kompakte Baumdarstellung
   */
  generateCompactTree(tree, title = 'File Tree') {
    const box = boxen(
      TreeUtils.formatTreeToCompact(tree),
      {
        padding: 1,
        margin: 1,
        borderStyle: 'round',
        borderColor: 'cyan',
        title: chalk.cyan.bold(title),
        titleAlignment: 'center'
      }
    );
    
    return box;
  }

  /**
   * Zeige die aktuelle Struktur als Baum
   * @param {Array} filePaths - Liste von Dateipfaden
   */
  displayCurrentTree(filePaths) {
    console.log(chalk.cyan.bold('\n📁 Current Repository Structure\n'));
    
    const tree = TreeUtils.createTreeFromCurrentStructure(this.cwd, filePaths);
    const treeAscii = TreeUtils.formatTreeToAscii(tree, true);
    
    console.log(treeAscii);
    
    // Statistiken
    const stats = this.calculateTreeStats(tree);
    console.log(chalk.gray('\n' + '─'.repeat(50)));
    console.log(chalk.yellow.bold('📊 Statistics:'));
    console.log(chalk.gray(`  Directories: ${stats.directories}`));
    console.log(chalk.gray(`  Files: ${stats.files}`));
    console.log(chalk.gray(`  Max depth: ${stats.maxDepth}`));
    console.log(chalk.gray(`  Avg files per directory: ${stats.avgFilesPerDir.toFixed(1)}`));
  }

  /**
   * Zeige die vorgeschlagene Struktur als Baum
   * @param {Array} currentPaths - Aktuelle Dateipfade
   * @param {Array} mappings - Mappings von alt zu neu
   */
  displayProposedTree(currentPaths, mappings) {
    console.log(chalk.green.bold('\n✨ Proposed Structure\n'));
    
    const tree = TreeUtils.createTreeFromProposedStructure(this.cwd, currentPaths, mappings);
    const treeAscii = TreeUtils.formatTreeToAscii(tree, true);
    
    console.log(treeAscii);
    
    // Markiere geänderte Pfade
    const changedPaths = new Set(mappings.map(m => m.proposed));
    console.log(chalk.yellow('\n🔄 Files to be moved:'));
    mappings.forEach(mapping => {
      console.log(chalk.gray(`  ${mapping.current} → ${mapping.proposed}`));
    });
  }

  /**
   * Berechne Statistiken für einen Baum
   * @param {Object} tree - Baumstruktur
   * @returns {Object} Statistiken
   */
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
          const childValues = Object.values(node.children);
          const fileCount = childValues.filter(c => c.type === 'file').length;
          
          if (fileCount > 0) {
            totalFilesInDirs += fileCount;
            dirsWithFiles++;
          }
          
          childValues.forEach(child => traverse(child, depth + 1));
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

  /**
   * Finde problematische Verzeichnisse im Baum
   * @param {Object} tree - Baumstruktur
   * @returns {Array} Liste von problematischen Verzeichnissen
   */
  findProblematicDirectories(tree) {
    const problems = [];
    
    const traverse = (node, path = '') => {
      if (node.type === 'directory' && node.children) {
        const children = Object.values(node.children);
        const fileCount = children.filter(c => c.type === 'file').length;
        const dirCount = children.filter(c => c.type === 'directory').length;
        
        // God Directory: Zu viele Dateien
        if (fileCount > 15) {
          problems.push({
            type: 'GOD_DIRECTORY',
            path: path + node.name,
            files: fileCount,
            directories: dirCount,
            severity: fileCount > 30 ? 'HIGH' : fileCount > 20 ? 'MEDIUM' : 'LOW'
          });
        }
        
        // Empty Directory: Nur Verzeichnisse, keine Dateien
        if (fileCount === 0 && dirCount > 0) {
          problems.push({
            type: 'EMPTY_DIRECTORY',
            path: path + node.name,
            files: 0,
            directories: dirCount,
            severity: 'LOW'
          });
        }
        
        // Flat Directory: Viele Dateien, keine Unterverzeichnisse
        if (fileCount > 10 && dirCount === 0) {
          problems.push({
            type: 'FLAT_DIRECTORY',
            path: path + node.name,
            files: fileCount,
            directories: 0,
            severity: 'MEDIUM'
          });
        }
        
        // Rekursion für Unterverzeichnisse
        children.forEach(child => {
          if (child.type === 'directory') {
            traverse(child, path + node.name + '/');
          }
        });
      }
    };
    
    traverse(tree);
    return problems;
  }

  /**
   * Zeige eine Baumansicht mit hervorgehobenen Problemen
   * @param {Object} tree - Baumstruktur
   * @param {Array} problems - Liste von Problemen
   */
  displayTreeWithProblems(tree, problems) {
    console.log(chalk.cyan.bold('\n🌳 Repository Structure with Issues\n'));
    
    // Konvertiere Probleme zu einem Set für schnellen Zugriff
    const problemPaths = new Set(problems.map(p => p.path));
    
    const lines = [];
    const traverse = (node, prefix = '', isLast = true, path = '') => {
      const currentPath = path + (path ? '/' : '') + node.name;
      const hasProblem = problemPaths.has(currentPath);
      
      const connector = prefix === '' ? '' : (isLast ? '└─ ' : '├─ ');
      const icon = TreeUtils._getIconForType(node.type, node.name);
      const suffix = node.type === 'directory' ? '/' : '';
      
      // Farbe basierend auf Problemtyp
      let coloredName = node.name;
      if (hasProblem) {
        const problem = problems.find(p => p.path === currentPath);
        if (problem.type === 'GOD_DIRECTORY') {
          coloredName = chalk.red(node.name);
        } else if (problem.type === 'FLAT_DIRECTORY') {
          coloredName = chalk.yellow(node.name);
        } else if (problem.type === 'EMPTY_DIRECTORY') {
          coloredName = chalk.gray(node.name);
        }
      }
      
      lines.push(`${prefix}${connector}${icon}${coloredName}${suffix}`);
      
      if (node.type === 'directory' && node.children) {
        const children = Object.values(node.children);
        const sortedChildren = children.sort((a, b) => {
          if (a.type === 'directory' && b.type !== 'directory') return -1;
          if (a.type !== 'directory' && b.type === 'directory') return 1;
          return a.name.localeCompare(b.name);
        });
        
        sortedChildren.forEach((child, index) => {
          const childIsLast = index === sortedChildren.length - 1;
          const childPrefix = prefix + (isLast ? '   ' : '│  ');
          traverse(child, childPrefix, childIsLast, currentPath);
        });
      }
    };
    
    traverse(tree);
    console.log(lines.join('\n'));
    
    // Problem-Legende
    if (problems.length > 0) {
      console.log(chalk.yellow.bold('\n⚠️  Problem Legend:'));
      console.log(chalk.red('  Red: God directory (too many files)'));
      console.log(chalk.yellow('  Yellow: Flat directory (needs subdirectories)'));
      console.log(chalk.gray('  Gray: Empty directory (no files)'));
    }
  }

  async ensureDirectories() {
    await fs.mkdir(this.reportsDir, { recursive: true });
  }
}

module.exports = { StructureReporter };