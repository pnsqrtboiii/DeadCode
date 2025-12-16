const inquirer = require('inquirer');
const chalk = require('chalk');
const boxen = require('boxen').default;
const path = require('path');
const fs = require('fs').promises;
const Table = require('cli-table3');
const { Analyzer } = require('./analyzer');
const { Cleaner } = require('./cleaner');
const { Reporter } = require('./reporter');

async function startInteractiveUI(cwd, config) {
  console.clear();
  
  const welcomeBox = boxen(
    chalk.cyan.bold('🧹 Dead Code Cleaner') + 
    '\n' + chalk.gray('Find and remove unused code'),
    {
      padding: 1,
      margin: 1,
      borderStyle: 'round',
      borderColor: 'cyan'
    }
  );
  
  console.log(welcomeBox);
  
  const { action } = await inquirer.prompt([
    {
      type: 'list',
      name: 'action',
      message: 'What would you like to do?',
      choices: [
        { name: '🔍 Analyze project', value: 'analyze' },
        { name: '🧹 Clean dead code', value: 'clean' },
        { name: '📊 View report', value: 'report' },
        { name: '⚙️  Configuration', value: 'config' },
        new inquirer.Separator(),
        { name: '❌ Exit', value: 'exit' }
      ]
    }
  ]);
  
  switch (action) {
    case 'analyze':
      await runAnalysisUI(cwd, config);
      break;
    case 'clean':
      await runCleanupUI(cwd, config);
      break;
    case 'report':
      await runReportUI(cwd);
      break;
    case 'config':
      await runConfigUI(config);
      break;
    case 'exit':
      console.log(chalk.gray('\nGoodbye!\n'));
      process.exit(0);
  }
  
  const { returnToMenu } = await inquirer.prompt([
    {
      type: 'confirm',
      name: 'returnToMenu',
      message: 'Return to main menu?',
      default: true
    }
  ]);
  
  if (returnToMenu) {
    await startInteractiveUI(cwd, config);
  }
}

async function runAnalysisUI(cwd, config) {
  console.log(chalk.cyan.bold('\n🔍 Analysis\n'));
  
  const analyzer = new Analyzer(config);
  const detectedEntries = await analyzer.detectEntryPoints(cwd);
  
  const { entryPoints } = await inquirer.prompt([
    {
      type: 'checkbox',
      name: 'entryPoints',
      message: 'Select entry points:',
      choices: detectedEntries.map(entry => ({
        name: entry,
        value: entry,
        checked: entry.includes('index.js') || entry.includes('main.js')
      })),
      validate: answer => answer.length > 0 || 'Select at least one entry point'
    }
  ]);
  
  console.log(chalk.gray(`\nAnalyzing ${entryPoints.length} entry points...`));
  
  const report = await analyzer.analyze(cwd, entryPoints);
  
  const reporter = new Reporter(cwd);
  const reportPath = await reporter.saveReport(report, `report-${Date.now()}.json`);
  
  await reporter.displaySummary(report, reportPath);
}

async function runCleanupUI(cwd, config) {
  console.log(chalk.cyan.bold('\n🧹 Cleanup\n'));
  
  const reporter = new Reporter(cwd);
  const latestReport = await reporter.getLatestReport();
  
  if (!latestReport) {
    console.log(chalk.yellow('No analysis reports found.'));
    console.log(chalk.gray('Run an analysis first.\n'));
    return;
  }
  
  const report = await reporter.loadReport(latestReport);
  const totalItems = reporter.countTotalItems(report);
  
  if (totalItems === 0) {
    console.log(chalk.green('✅ No dead code to clean!'));
    return;
  }
  
  const { cleanupMode } = await inquirer.prompt([
    {
      type: 'list',
      name: 'cleanupMode',
      message: 'Cleanup mode:',
      choices: [
        { name: 'Preview changes (dry run)', value: 'preview' },
        { name: 'Clean all', value: 'clean' },
        { name: 'Interactive cleanup', value: 'interactive' }
      ]
    }
  ]);
  
  const { confirmed } = await inquirer.prompt([
    {
      type: 'confirm',
      name: 'confirmed',
      message: cleanupMode === 'preview' 
        ? 'Preview cleanup?' 
        : `Clean ${totalItems} items?`,
      default: false
    }
  ]);
  
  if (!confirmed) {
    console.log(chalk.yellow('Cancelled.'));
    return;
  }
  
  const cleaner = new Cleaner(config);
  const result = await cleaner.clean(report, cwd, {
    dryRun: cleanupMode === 'preview',
    interactive: cleanupMode === 'interactive',
    yes: cleanupMode === 'clean'
  });
  
  console.log(chalk.cyan.bold('\n📊 Results\n'));
  
  if (result.dryRun) {
    console.log(chalk.yellow('Preview completed. No files modified.'));
  } else {
    console.log(chalk.green('✅ Cleanup completed!'));
    
    if (result.fileRemovals > 0) {
      console.log(`Removed ${result.fileRemovals} files`);
    }
    
    if (result.itemsRemoved.total > 0) {
      console.log(`Removed ${result.itemsRemoved.total} items`);
    }
    
    if (result.backupCreated) {
      console.log(chalk.gray(`Backup: ${result.backupPath}`));
    }
  }
}

async function runReportUI(cwd) {
  const reporter = new Reporter(cwd);
  const latestReport = await reporter.getLatestReport();
  
  if (!latestReport) {
    console.log(chalk.yellow('No reports found.'));
    return;
  }
  
  const report = await reporter.loadReport(latestReport);
  
  const { viewMode } = await inquirer.prompt([
    {
      type: 'list',
      name: 'viewMode',
      message: 'View mode:',
      choices: [
        { name: 'Summary', value: 'summary' },
        { name: 'Full report', value: 'full' },
        { name: 'Analytics', value: 'analytics' }
      ]
    }
  ]);
  
  switch (viewMode) {
    case 'summary':
      await reporter.displaySummary(report, latestReport);
      break;
    case 'full':
      await reporter.displayFullReport(report);
      break;
    case 'analytics':
      displayAnalytics(report, reporter);
      break;
  }
}

function displayAnalytics(report, reporter) {
  console.log(chalk.cyan.bold('\n📈 Analytics\n'));
  
  const totalItems = reporter.countTotalItems(report);
  const totalFiles = report.metadata.analyzedFiles || 0;
  const unusedFiles = report.unusedFiles.length;
  const usedFiles = totalFiles - unusedFiles;
  const healthPercentage = totalFiles > 0 ? Math.round((usedFiles / totalFiles) * 100) : 100;
  
  // Health bar
  const barLength = 30;
  const filledLength = Math.round((healthPercentage / 100) * barLength);
  const healthBar = '█'.repeat(filledLength) + '░'.repeat(barLength - filledLength);
  
  console.log(chalk.green(`Code health: ${healthPercentage}%`));
  console.log(chalk.yellow(`[${healthBar}]`));
  console.log();
  
  // Statistics table
  const statsTable = new Table();
  
  statsTable.push(
    ['Files analyzed', report.metadata.analyzedFiles],
    ['Used files', usedFiles],
    ['Unused files', unusedFiles],
    ['Dead code items', totalItems],
    ['Analysis time', `${report.metadata.analysisDuration || 0}ms`]
  );
  
  console.log(statsTable.toString());
  
  // Recommendations
  console.log(chalk.cyan.bold('\n💡 Recommendations'));
  
  if (totalItems === 0) {
    console.log(chalk.green('✅ Codebase is clean'));
  } else if (unusedFiles > 5) {
    console.log(chalk.yellow('Consider removing unused files'));
  } else if (report.unusedExports.length > 10) {
    console.log(chalk.yellow('Consider reducing unused exports'));
  } else {
    console.log(chalk.yellow(`Run cleanup to remove ${totalItems} items`));
  }
}

async function runConfigUI(config) {
  console.log(chalk.cyan.bold('\n⚙️  Configuration\n'));
  
  const configTable = new Table({
    head: ['Setting', 'Value'],
    colWidths: [25, 50]
  });
  
  Object.entries(config).forEach(([key, value]) => {
    if (typeof value === 'object') {
      configTable.push([key, JSON.stringify(value, null, 2)]);
    } else {
      configTable.push([key, String(value)]);
    }
  });
  
  console.log(configTable.toString());
}

module.exports = { startInteractiveUI }; 