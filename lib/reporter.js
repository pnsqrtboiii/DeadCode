const path = require('path');
const fs = require('fs').promises;
const chalk = require('chalk');
const boxen = require('boxen').default;
const Table = require('cli-table3');

class Reporter {
  constructor(cwd) {
    this.cwd = cwd;
    this.deadcodeDir = path.join(cwd, '.deadcode');
    this.reportsDir = path.join(this.deadcodeDir, 'reports');
  }

  async saveReport(report, filename = 'report.json') {
  await this.ensureDirectories();
  
  const reportPath = path.join(this.reportsDir, filename);
  const reportData = {
    ...report,
    metadata: {
      ...report.metadata,
      savedAt: new Date().toISOString(),
      reportPath: path.relative(this.cwd, reportPath),
      reportFilename: filename  // Füge den Dateinamen hinzu
    }
  };
  
  // Speichere den eigentlichen Report
  await fs.writeFile(reportPath, JSON.stringify(reportData, null, 2), 'utf-8');
  
  // ERSTELLE EINE ECHTE latest.json DATEI STATT EINES SYMLINKS
  const latestPath = path.join(this.reportsDir, 'latest.json');
  
  // Erstelle eine vereinfachte Version für latest.json
  const latestData = {
    ...reportData,
    // Optional: Kürze die Daten für latest.json
    unusedFiles: reportData.unusedFiles?.slice(0, 20) || [],
    unusedExports: reportData.unusedExports?.slice(0, 50) || [],
    unusedImports: reportData.unusedImports?.slice(0, 50) || [],
    unusedFunctions: reportData.unusedFunctions?.slice(0, 30) || [],
    unusedVariables: reportData.unusedVariables?.slice(0, 30) || [],
    unusedClasses: reportData.unusedClasses?.slice(0, 10) || [],
    unusedParameters: reportData.unusedParameters?.slice(0, 20) || [],
    metadata: {
      ...reportData.metadata,
      isLatest: true,
      originalReport: filename  // Referenz auf die vollständige Datei
    }
  };
  
  await fs.writeFile(latestPath, JSON.stringify(latestData, null, 2), 'utf-8');
  
  console.log(`✅ Report saved: ${reportPath}`);
  console.log(`✅ Latest report updated: ${latestPath}`);
  
  return reportPath;
}

  async saveSummary(report, filename = 'summary.txt') {
    const summaryPath = path.join(this.deadcodeDir, filename);
    const summary = this.generateTextSummary(report);
    
    await fs.writeFile(summaryPath, summary, 'utf-8');
    return summaryPath;
  }

  async getLatestReport() {
  try {
    const latestPath = path.join(this.reportsDir, 'latest.json');
    await fs.access(latestPath);
    
    // Lade die latest.json Datei
    const content = await fs.readFile(latestPath, 'utf-8');
    const latestData = JSON.parse(content);
    
    // Wenn latest.json auf eine vollständige Datei verweist, lade diese
    if (latestData.metadata?.originalReport) {
      const fullReportPath = path.join(this.reportsDir, latestData.metadata.originalReport);
      try {
        await fs.access(fullReportPath);
        return fullReportPath;
      } catch {
        // Falls die vollständige Datei nicht existiert, bleibe bei latest.json
        return latestPath;
      }
    }
    
    return latestPath;
  } catch {
    // Fallback: finde den neuesten Report nach Dateinamen sortiert
    try {
      const files = await fs.readdir(this.reportsDir);
      const reportFiles = files
        .filter(f => f.endsWith('.json') && f.startsWith('report-'))
        .sort()
        .reverse();
      
      if (reportFiles.length > 0) {
        return path.join(this.reportsDir, reportFiles[0]);
      }
      
      return null;
    } catch {
      return null;
    }
  }
}

   async loadReport(reportPath) {
        const content = await fs.readFile(reportPath, 'utf-8');
        return JSON.parse(content);
    }

  async displaySummary(report, reportPath) {
    const totalItems = this.countTotalItems(report);
    
    // Boxed header
    const header = boxen(
      chalk.cyan.bold('📊 Dead Code Analysis Report'),
      {
        padding: 1,
        margin: 1,
        borderStyle: 'round',
        borderColor: 'cyan'
      }
    );
    
    console.log(header);
    
    // Summary table
    const summaryTable = new Table({
      head: [
        chalk.cyan('Type'),
        chalk.cyan('Count'),
        chalk.cyan('Status')
      ],
      colWidths: [20, 15, 25],
      style: {
        head: ['cyan'],
        border: ['gray']
      }
    });
    
    summaryTable.push(
      ['📁 Unused Files', report.unusedFiles.length, this.formatStatus(report.unusedFiles.length)],
      ['📤 Unused Exports', report.unusedExports.length, this.formatStatus(report.unusedExports.length)],
      ['📥 Unused Imports', report.unusedImports.length, this.formatStatus(report.unusedImports.length)],
      ['🔧 Unused Functions', report.unusedFunctions?.length || 0, this.formatStatus(report.unusedFunctions?.length || 0)],
      ['📦 Unused Variables', report.unusedVariables?.length || 0, this.formatStatus(report.unusedVariables?.length || 0)],
      ['⚛️  Unused States', report.unusedStates?.length || 0, this.formatStatus(report.unusedStates?.length || 0)],
      ['🏛️  Unused Classes', report.unusedClasses?.length || 0, this.formatStatus(report.unusedClasses?.length || 0)],
      ['🔢 Unused Parameters', report.unusedParameters?.length || 0, this.formatStatus(report.unusedParameters?.length || 0)]
    );
    
    console.log(summaryTable.toString());
    
    // Statistics
    console.log(chalk.gray('─'.repeat(50)));
    console.log(chalk.bold('📈 Statistics:'));
    
    const statsTable = new Table({
      style: {
        border: ['gray'],
        head: []
      }
    });
    
    statsTable.push(
      ['Total Files Analyzed', chalk.bold(report.metadata.analyzedFiles)],
      ['Analysis Duration', chalk.bold(`${report.metadata.analysisDuration || 0}ms`)],
      ['Total Dead Code Items', chalk.bold(totalItems)],
      ['Report Location', chalk.cyan(path.relative(this.cwd, reportPath))]
    );
    
    console.log(statsTable.toString());
    
    // Top unused files
    if (report.unusedFiles.length > 0) {
      console.log(chalk.gray('─'.repeat(50)));
      console.log(chalk.bold('📄 Top Unused Files:'));
      
      const topFiles = report.unusedFiles
        .sort((a, b) => b.size - a.size)
        .slice(0, 5);
      
      topFiles.forEach((file, i) => {
        const size = this.formatBytes(file.size);
        console.log(`  ${i + 1}. ${chalk.yellow(file.path)} ${chalk.gray(`(${size})`)}`);
      });
      
      if (report.unusedFiles.length > 5) {
        console.log(chalk.gray(`  ... and ${report.unusedFiles.length - 5} more`));
      }
    }
    
    // Next steps
    console.log(chalk.gray('─'.repeat(50)));
    console.log(chalk.bold('🚀 Next Steps:'));
    
    if (totalItems > 0) {
      console.log(chalk.green(`  To clean up, run:`));
      console.log(chalk.cyan(`    deadcode clean`));
      console.log(chalk.gray(`  Preview changes first:`));
      console.log(chalk.cyan(`    deadcode clean --dry-run`));
    } else {
      console.log(chalk.green(`  🎉 No dead code found! Your codebase is clean.`));
    }
    
    console.log(chalk.gray('\n📁 Reports are saved in: ') + chalk.cyan('.deadcode/reports/'));
  }

  async displayFullReport(report) {
    console.log(chalk.cyan.bold('\n📋 Full Analysis Report\n'));
    
    // Display each section in detail
    if (report.unusedFiles.length > 0) {
      console.log(chalk.yellow.bold('📄 Unused Files:'));
      report.unusedFiles.forEach(file => {
        console.log(`  ${chalk.yellow('•')} ${file.path} ${chalk.gray(`(${this.formatBytes(file.size)})`)}`);
        console.log(`    ${chalk.gray(file.reason)}`);
      });
      console.log();
    }
    
    if (report.unusedExports.length > 0) {
      console.log(chalk.yellow.bold('📤 Unused Exports:'));
      report.unusedExports.forEach(exp => {
        const location = exp.location ? 
          `line ${exp.location.start.line}` : '';
        console.log(`  ${chalk.yellow('•')} ${exp.file}: ${exp.name} ${chalk.gray(`(${exp.type})`)}`);
        if (location) console.log(`    ${chalk.gray(location)}`);
      });
      console.log();
    }
    
    if (report.unusedImports.length > 0) {
      console.log(chalk.yellow.bold('📥 Unused Imports:'));
      report.unusedImports.forEach(imp => {
        console.log(`  ${chalk.yellow('•')} ${imp.file}: ${imp.imported} from ${imp.source}`);
        console.log(`    ${chalk.gray(`as ${imp.local}`)}`);
      });
      console.log();
    }
    
    // Display errors and warnings
    if (report.errors.length > 0) {
      console.log(chalk.red.bold('❌ Errors:'));
      report.errors.forEach(error => {
        console.log(`  ${chalk.red('•')} ${error.file}:`);
        error.errors.forEach(err => console.log(`    ${chalk.gray(err)}`));
      });
    }
  }

  generateTextSummary(report) {
    const totalItems = this.countTotalItems(report);
    
    let summary = `Dead Code Analysis Report\n`;
    summary += `Generated: ${new Date().toLocaleString()}\n`;
    summary += `────────────────────────────\n\n`;
    
    summary += `Summary:\n`;
    summary += `  • Files Analyzed: ${report.metadata.analyzedFiles}\n`;
    summary += `  • Analysis Duration: ${report.metadata.analysisDuration || 0}ms\n`;
    summary += `  • Total Dead Code Items: ${totalItems}\n\n`;
    
    summary += `Breakdown:\n`;
    summary += `  • Unused Files: ${report.unusedFiles.length}\n`;
    summary += `  • Unused Exports: ${report.unusedExports.length}\n`;
    summary += `  • Unused Imports: ${report.unusedImports.length}\n`;
    summary += `  • Unused Functions: ${report.unusedFunctions?.length || 0}\n`;
    summary += `  • Unused Variables: ${report.unusedVariables?.length || 0}\n`;
    summary += `  • Unused Classes: ${report.unusedClasses?.length || 0}\n\n`;
    
    if (totalItems > 0) {
      summary += `Next Steps:\n`;
      summary += `  Run 'deadcode clean' to remove dead code.\n`;
      summary += `  Use 'deadcode clean --dry-run' to preview changes.\n`;
    } else {
      summary += `🎉 No dead code found!\n`;
    }
    
    return summary;
  }

  countTotalItems(report) {
    return report.unusedFiles.length +
           report.unusedExports.length +
           report.unusedImports.length +
           (report.unusedFunctions?.length || 0) +
           (report.unusedVariables?.length || 0) +
           (report.unusedStates?.length || 0) +
           (report.unusedClasses?.length || 0) +
           (report.unusedParameters?.length || 0);
  }

  formatStatus(count) {
    if (count === 0) {
      return chalk.green('✅ Clean');
    } else if (count < 10) {
      return chalk.yellow(`⚠️  ${count} items`);
    } else {
      return chalk.red(`❌ ${count} items`);
    }
  }

  formatBytes(bytes) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  }

  async ensureDirectories() {
    await fs.mkdir(this.deadcodeDir, { recursive: true });
    await fs.mkdir(this.reportsDir, { recursive: true });
  }
}

module.exports = { Reporter };