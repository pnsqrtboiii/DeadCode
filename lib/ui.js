// ui.js - Vollständig mit Repository-Struktur-Feature
const inquirer = require('inquirer');
const chalk = require('chalk');
const boxen = require('boxen').default;
const path = require('path');
const fs = require('fs').promises;
const Table = require('cli-table3');
const { Analyzer } = require('./analyzer');
const { Cleaner } = require('./cleaner');
const { Reporter } = require('./reporter');
const { StructureOptimizer } = require('./structure-optimizer');
const { StructureReporter } = require('./structure-reporter');
const TreeUtils = require('./tree-utils');

async function displayStructureDetails(report, optimizer) {
  console.log(chalk.cyan.bold('\n🔍 Detailed Structure Analysis\n'));
  
  const { detailType } = await inquirer.prompt([
    {
      type: 'list',
      name: 'detailType',
      message: 'What details would you like to see?',
      choices: [
        { name: '🌳 Current file tree', value: 'currentTree' },
        { name: '✨ Proposed file tree', value: 'proposedTree' },
        { name: '🔄 Tree comparison', value: 'treeComparison' },
        { name: '📁 File distribution analysis', value: 'distribution' },
        { name: '🎯 Cluster analysis', value: 'clusters' },
        { name: '⚠️  Problem details', value: 'problems' },
        { name: '📄 Proposed file moves', value: 'moves' },
        { name: '↩️  Back', value: 'back' }
      ]
    }
  ]);
  
  if (detailType === 'back') {
    return;
  }
  
  // Holen der aktuellen Dateipfade
  const currentPaths = optimizer.getCurrentFilePaths();
  const structureReporter = new StructureReporter(optimizer.cwd);
  
  switch (detailType) {
    case 'currentTree':
      displayCurrentTree(structureReporter, currentPaths);
      break;
    case 'proposedTree':
      displayProposedTree(structureReporter, currentPaths, report);
      break;
    case 'treeComparison':
      displayTreeComparison(structureReporter, currentPaths, report);
      break;
    case 'distribution':
      displayDistributionDetails(report);
      break;
    case 'clusters':
      displayClusterDetails(report);
      break;
    case 'problems':
      displayProblemDetails(report);
      break;
    case 'moves':
      displayFileMappings(report);
      break;
  }
}

function displayCurrentTree(structureReporter, currentPaths) {
  console.clear();
  console.log(chalk.cyan.bold('📁 Current Repository Structure\n'));
  
  structureReporter.displayCurrentTree(currentPaths);
  
  // Baumstatistiken
  const tree = TreeUtils.createTreeFromCurrentStructure(structureReporter.cwd, currentPaths);
  const problems = structureReporter.findProblematicDirectories(tree);
  
  if (problems.length > 0) {
    console.log(chalk.yellow.bold('\n⚠️  Structural Issues Found:'));
    problems.forEach(problem => {
      const icon = problem.severity === 'HIGH' ? '🔴' :
                  problem.severity === 'MEDIUM' ? '🟡' : '⚪';
      console.log(`${icon} ${problem.type}: ${problem.path} (${problem.files} files)`);
    });
  }
  
  // Empfehlungen
  console.log(chalk.cyan.bold('\n💡 Recommendations:'));
  const stats = structureReporter.calculateTreeStats(tree);
  
  if (stats.maxDepth > 4) {
    console.log(chalk.yellow('• Consider flattening directory structure (current depth: ' + stats.maxDepth + ')'));
  }
  
  if (stats.avgFilesPerDir > 10) {
    console.log(chalk.yellow('• Some directories have many files (avg: ' + stats.avgFilesPerDir.toFixed(1) + ' per dir)'));
  }
  
  const problemCount = problems.filter(p => p.severity === 'HIGH' || p.severity === 'MEDIUM').length;
  if (problemCount > 0) {
    console.log(chalk.yellow(`• Address ${problemCount} structural issues`));
  }
}

function displayProposedTree(structureReporter, currentPaths, report) {
  console.clear();
  
  if (!report.fileMappings || report.fileMappings.length === 0) {
    console.log(chalk.yellow('No structural changes proposed.'));
    return;
  }
  
  structureReporter.displayProposedTree(currentPaths, report.fileMappings);
  
  // Erstelle den vorgeschlagenen Baum für Statistiken
  const proposedTree = TreeUtils.createTreeFromProposedStructure(
    structureReporter.cwd,
    currentPaths,
    report.fileMappings
  );
  
  const proposedStats = structureReporter.calculateTreeStats(proposedTree);
  
  console.log(chalk.cyan.bold('\n📊 Proposed Structure Benefits:'));
  
  // Vergleiche mit aktueller Struktur (vereinfacht)
  const currentTree = TreeUtils.createTreeFromCurrentStructure(structureReporter.cwd, currentPaths);
  const currentStats = structureReporter.calculateTreeStats(currentTree);
  
  if (proposedStats.maxDepth < currentStats.maxDepth) {
    console.log(chalk.green(`✅ Reduced directory depth: ${currentStats.maxDepth} → ${proposedStats.maxDepth}`));
  }
  
  if (proposedStats.avgFilesPerDir < currentStats.avgFilesPerDir) {
    console.log(chalk.green(`✅ Better file distribution: ${currentStats.avgFilesPerDir.toFixed(1)} → ${proposedStats.avgFilesPerDir.toFixed(1)} avg files per dir`));
  }
  
  // Feature-basierte Struktur
  const featureDirs = report.fileMappings
    .map(m => m.proposed)
    .filter(p => p.includes('features/'))
    .map(p => p.split('/')[1])
    .filter((v, i, a) => a.indexOf(v) === i);
  
  if (featureDirs.length > 0) {
    console.log(chalk.green(`✅ Created ${featureDirs.length} feature directories: ${featureDirs.join(', ')}`));
  }
}

function displayTreeComparison(structureReporter, currentPaths, report) {
  console.clear();
  
  if (!report.fileMappings || report.fileMappings.length === 0) {
    console.log(chalk.yellow('No structural changes to compare.'));
    return;
  }
  
  console.log(chalk.cyan.bold('🔄 Structure Comparison\n'));
  console.log(chalk.gray('Left: Current structure | Right: Proposed structure\n'));
  
  const currentTree = TreeUtils.createTreeFromCurrentStructure(structureReporter.cwd, currentPaths);
  const proposedTree = TreeUtils.createTreeFromProposedStructure(
    structureReporter.cwd,
    currentPaths,
    report.fileMappings
  );
  
  const comparison = structureReporter.generateTreeComparison(currentTree, proposedTree);
  console.log(comparison);
  
  // Zusammenfassung der Änderungen
  console.log(chalk.cyan.bold('\n📋 Change Summary:'));
  
  const changesByType = {
    feature: report.fileMappings.filter(m => m.proposed.includes('features/')).length,
    shared: report.fileMappings.filter(m => m.proposed.includes('shared/')).length,
    other: report.fileMappings.filter(m => !m.proposed.includes('features/') && !m.proposed.includes('shared/')).length
  };
  
  if (changesByType.feature > 0) {
    console.log(chalk.green(`• ${changesByType.feature} files moved to feature directories`));
  }
  
  if (changesByType.shared > 0) {
    console.log(chalk.green(`• ${changesByType.shared} files moved to shared directory`));
  }
  
  if (changesByType.other > 0) {
    console.log(chalk.gray(`• ${changesByType.other} other file moves`));
  }
  
  // Risikoanalyse
  const highRisk = report.fileMappings.filter(m => m.risk === 'HIGH').length;
  const mediumRisk = report.fileMappings.filter(m => m.risk === 'MEDIUM').length;
  
  if (highRisk > 0) {
    console.log(chalk.yellow(`⚠️  ${highRisk} high-risk changes (frequently imported files)`));
  }
  
  if (mediumRisk > 0) {
    console.log(chalk.yellow(`• ${mediumRisk} medium-risk changes`));
  }
}

// In der runStructureAnalysis Funktion (oder wo du den Bericht anzeigst):
async function runStructureAnalysis(cwd, config, structureOptimizer, structureReporter) {
  console.log(chalk.cyan.bold('\n📊 Structure Analysis\n'));
  
  const { generateVisual } = await inquirer.prompt([
    {
      type: 'confirm',
      name: 'generateVisual',
      message: 'Generate visual tree structure?',
      default: true
    }
  ]);
  
  console.log(chalk.gray('Analyzing repository structure...'));
  
  try {
    const report = await structureOptimizer.analyze();
    const currentPaths = structureOptimizer.getCurrentFilePaths();
    
    // Save report
    const reportPath = await structureReporter.saveStructureReport(
      report, 
      `structure-analysis-${Date.now()}.json`
    );
    
    // Display interactive report
    structureReporter.displayInteractiveReport(report);
    
    // Generate visual tree if requested
    if (generateVisual) {
      console.log(chalk.cyan.bold('\n🌳 Structure Visualization\n'));
      
      // Zeige aktuellen Baum
      structureReporter.displayCurrentTree(currentPaths);
      
      // Zeige vorgeschlagenen Baum wenn Änderungen existieren
      if (report.fileMappings && report.fileMappings.length > 0) {
        console.log('\n' + '═'.repeat(60));
        structureReporter.displayProposedTree(currentPaths, report.fileMappings);
      }
      
      // Speichere Visualisierung
      const visualTree = structureReporter.generateTreeVisualization(report, currentPaths);
      const visualPath = await structureReporter.saveVisualReport(
        { visualization: visualTree, report: report }, 
        'structure-visual.txt'
      );
      console.log(chalk.gray(`\n📋 Visual report saved: ${path.relative(cwd, visualPath)}`));
    }
    
    console.log(chalk.gray(`\n📁 Full report saved: ${path.relative(cwd, reportPath)}`));
    
    // Ask if user wants to see details
    const { seeDetails } = await inquirer.prompt([
      {
        type: 'confirm',
        name: 'seeDetails',
        message: 'View detailed analysis and trees?',
        default: false
      }
    ]);
    
    if (seeDetails) {
      await displayStructureDetails(report, structureOptimizer);
    }
    
  } catch (error) {
    console.log(chalk.red(`Error during structure analysis: ${error.message}`));
  }
}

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
        { name: '🏗️  Optimize structure', value: 'structure' },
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
    case 'structure':
      await runStructureUI(cwd, config);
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

async function runStructureUI(cwd, config) {
  console.log(chalk.cyan.bold('\n🏗️  Repository Structure Optimization\n'));
  
  const { action } = await inquirer.prompt([
    {
      type: 'list',
      name: 'action',
      message: 'What would you like to do?',
      choices: [
        { name: '📊 Analyze structure only', value: 'analyze' },
        { name: '🔄 Optimize structure (interactive)', value: 'optimize' },
        { name: '👁️  Preview optimization (dry run)', value: 'preview' },
        { name: '📋 View structure report', value: 'report' },
        { name: '📈 View structure analytics', value: 'analytics' },
        new inquirer.Separator(),
        { name: '↩️  Back to main menu', value: 'back' }
      ]
    }
  ]);
  
  if (action === 'back') {
    return;
  }
  
  const structureOptimizer = new StructureOptimizer(cwd, config);
  const structureReporter = new StructureReporter(cwd);
  
  switch (action) {
    case 'analyze':
      await runStructureAnalysis(cwd, config, structureOptimizer, structureReporter);
      break;
    case 'optimize':
      await runStructureOptimization(cwd, config, structureOptimizer, structureReporter, false);
      break;
    case 'preview':
      await runStructureOptimization(cwd, config, structureOptimizer, structureReporter, true);
      break;
    case 'report':
      await viewStructureReport(structureReporter);
      break;
    case 'analytics':
      await viewStructureAnalytics(cwd, config, structureOptimizer, structureReporter);
      break;
  }
}

async function runStructureAnalysis(cwd, config, structureOptimizer, structureReporter) {
  console.log(chalk.cyan.bold('\n📊 Structure Analysis\n'));
  
  const { generateVisual } = await inquirer.prompt([
    {
      type: 'confirm',
      name: 'generateVisual',
      message: 'Generate visual structure report?',
      default: true
    }
  ]);
  
  console.log(chalk.gray('Analyzing repository structure...'));
  
  try {
    const report = await structureOptimizer.analyze();
    
    // Save report
    const reportPath = await structureReporter.saveStructureReport(
      report, 
      `structure-analysis-${Date.now()}.json`
    );
    
    // Display interactive report
    structureReporter.displayInteractiveReport(report);
    
    // Generate visual report if requested
    if (generateVisual) {
      const visualPath = await structureReporter.saveVisualReport(report, 'structure-visual.txt');
      console.log(chalk.gray(`\n📋 Visual report saved: ${path.relative(cwd, visualPath)}`));
    }
    
    console.log(chalk.gray(`\n📁 Full report saved: ${path.relative(cwd, reportPath)}`));
    
    // Ask if user wants to see details
    const { seeDetails } = await inquirer.prompt([
      {
        type: 'confirm',
        name: 'seeDetails',
        message: 'View detailed problems and suggestions?',
        default: false
      }
    ]);
    
    if (seeDetails) {
      await displayStructureDetails(report);
    }
    
  } catch (error) {
    console.log(chalk.red(`Error during structure analysis: ${error.message}`));
  }
}

async function runStructureOptimization(cwd, config, structureOptimizer, structureReporter, dryRun) {
  console.log(chalk.cyan.bold(`\n🔄 Structure Optimization ${dryRun ? '(Preview)' : ''}\n`));
  
  if (dryRun) {
    console.log(chalk.yellow('⚠️  Running in preview mode. No files will be modified.'));
  } else {
    console.log(chalk.yellow('⚠️  This will move files and update import statements.'));
  }
  
  const { proceed } = await inquirer.prompt([
    {
      type: 'confirm',
      name: 'proceed',
      message: dryRun 
        ? 'Preview structure optimization?' 
        : 'Continue with structure optimization?',
      default: false
    }
  ]);
  
  if (!proceed) {
    console.log(chalk.yellow('Cancelled.'));
    return;
  }
  
  console.log(chalk.gray('\nStarting structure analysis...'));
  
  try {
    const result = await structureOptimizer.optimize({
      dryRun: dryRun,
      interactive: true
    });
    
    if (result.cancelled) {
      console.log(chalk.yellow('Optimization cancelled by user.'));
      return;
    }
    
    // Save optimization report
    if (result.report) {
      const reportPath = await structureReporter.saveStructureReport(
        result.report,
        `structure-optimization-${dryRun ? 'preview' : 'applied'}-${Date.now()}.json`
      );
      
      console.log(chalk.gray(`\n📁 Optimization report saved: ${path.relative(cwd, reportPath)}`));
    }
    
    // Show summary of what was done
    displayOptimizationSummary(result, dryRun);
    
    // Ask about next steps
    if (!dryRun && result.results && result.results.moved.length > 0) {
      await postOptimizationActions(cwd, config);
    }
    
  } catch (error) {
    console.log(chalk.red(`Error during structure optimization: ${error.message}`));
  }
}

async function displayOptimizationSummary(result, dryRun) {
  console.log(chalk.cyan.bold('\n📈 Optimization Summary\n'));
  
  const Table = require('cli-table3');
  const summaryTable = new Table({
    head: ['Action', 'Count', 'Details'],
    colWidths: [20, 10, 40]
  });
  
  if (result.results) {
    summaryTable.push(
      ['Files moved', result.results.moved.length, dryRun ? 'Would be moved' : 'Successfully moved'],
      ['Files skipped', result.results.skipped.length, 'Skipped by user'],
      ['Files failed', result.results.failed.length, 'Failed to move']
    );
  }
  
  console.log(summaryTable.toString());
  
  if (dryRun) {
    console.log(chalk.yellow('\n⚠️  This was a preview. No files were modified.'));
    console.log(chalk.gray('Run optimization without preview to apply changes.'));
  } else if (result.results && result.results.moved.length > 0) {
    console.log(chalk.green('\n✅ Optimization completed successfully!'));
    
    if (result.results.backupPath) {
      console.log(chalk.gray(`Backup created: ${path.relative(process.cwd(), result.results.backupPath)}`));
    }
  }
}

async function postOptimizationActions(cwd, config) {
  const { nextAction } = await inquirer.prompt([
    {
      type: 'list',
      name: 'nextAction',
      message: 'What would you like to do next?',
      choices: [
        { name: '🔍 Re-analyze for dead code', value: 'reanalyze' },
        { name: '🧹 Clean dead code', value: 'clean' },
        { name: '📊 View new structure report', value: 'report' },
        { name: '✅ Done', value: 'done' }
      ]
    }
  ]);
  
  switch (nextAction) {
    case 'reanalyze':
      console.log(chalk.gray('\nRe-analyzing project after restructuring...'));
      const analyzer = new Analyzer(config);
      const entryPoints = await analyzer.detectEntryPoints(cwd);
      const newReport = await analyzer.analyze(cwd, entryPoints);
      
      const reporter = new Reporter(cwd);
      const reportPath = await reporter.saveReport(newReport, `post-restructure-${Date.now()}.json`);
      
      await reporter.displaySummary(newReport, reportPath);
      break;
      
    case 'clean':
      await runCleanupUI(cwd, config);
      break;
      
    case 'report':
      await viewStructureReport(new (require('./structure-reporter'))(cwd));
      break;
  }
}

async function viewStructureReport(structureReporter) {
  console.log(chalk.cyan.bold('\n📋 Structure Reports\n'));
  
  try {
    const reportsDir = structureReporter.reportsDir;
    const files = await fs.readdir(reportsDir);
    
    const reportFiles = files
      .filter(f => f.endsWith('.json') && f !== 'latest.json')
      .sort()
      .reverse()
      .slice(0, 10); // Show last 10 reports
    
    if (reportFiles.length === 0) {
      console.log(chalk.yellow('No structure reports found.'));
      console.log(chalk.gray('Run a structure analysis first.'));
      return;
    }
    
    const { selectedReport } = await inquirer.prompt([
      {
        type: 'list',
        name: 'selectedReport',
        message: 'Select a report to view:',
        choices: reportFiles.map(file => ({
          name: `${file} (${new Date(parseInt(file.match(/\d+/)?.[0] || Date.now())).toLocaleString()})`,
          value: file
        })).concat([new inquirer.Separator(), { name: '↩️  Back', value: 'back' }])
      }
    ]);
    
    if (selectedReport === 'back') {
      return;
    }
    
    const reportPath = path.join(reportsDir, selectedReport);
    const reportContent = await fs.readFile(reportPath, 'utf-8');
    const report = JSON.parse(reportContent);
    
    const { viewMode } = await inquirer.prompt([
      {
        type: 'list',
        name: 'viewMode',
        message: 'How would you like to view the report?',
        choices: [
          { name: '📊 Summary', value: 'summary' },
          { name: '📋 Full details', value: 'full' },
          { name: '🌳 Visual tree', value: 'visual' },
          { name: '📁 File mappings', value: 'mappings' }
        ]
      }
    ]);
    
    switch (viewMode) {
      case 'summary':
        structureReporter.displayInteractiveReport(report);
        break;
      case 'full':
        displayFullStructureReport(report);
        break;
      case 'visual':
        const visualTree = structureReporter.generateVisualTree(report);
        console.log(visualTree);
        break;
      case 'mappings':
        displayFileMappings(report);
        break;
    }
    
  } catch (error) {
    console.log(chalk.yellow('Could not load structure reports.'));
  }
}

function displayFullStructureReport(report) {
  console.log(chalk.cyan.bold('\n📋 Full Structure Report\n'));
  
  // Metadata
  console.log(chalk.yellow.bold('📅 Metadata:'));
  const metaTable = new Table();
  metaTable.push(
    ['Generated at', new Date(report.metadata.generatedAt).toLocaleString()],
    ['Total files', report.metadata.totalFiles],
    ['Clusters detected', report.metadata.clustersDetected],
    ['Problems found', report.metadata.problemsFound],
    ['Files to move', report.metadata.filesToMove]
  );
  console.log(metaTable.toString());
  
  // Current metrics
  console.log(chalk.yellow.bold('\n📈 Current Metrics:'));
  const metricsTable = new Table();
  metricsTable.push(
    ['Average import depth', report.currentMetrics.averageImportDepth],
    ['Modularity score', report.currentMetrics.modularityScore]
  );
  console.log(metricsTable.toString());
  
  // File distribution
  console.log(chalk.yellow.bold('\n📁 File Distribution:'));
  for (const [dir, count] of Object.entries(report.currentMetrics.fileDistribution)) {
    console.log(`  ${dir}: ${count} files`);
  }
  
  // Clusters
  if (report.clusters && report.clusters.length > 0) {
    console.log(chalk.yellow.bold('\n🎯 Detected Clusters:'));
    report.clusters.forEach((cluster, index) => {
      console.log(`\n  ${index + 1}. ${cluster.id} (${cluster.type})`);
      console.log(`     Cohesion: ${cluster.cohesion.toFixed(2)}, Coupling: ${cluster.coupling.toFixed(2)}`);
      console.log(`     Files: ${cluster.files.length}`);
      if (cluster.files.length <= 5) {
        cluster.files.forEach(file => console.log(`       • ${file}`));
      } else {
        cluster.files.slice(0, 3).forEach(file => console.log(`       • ${file}`));
        console.log(`       • ... and ${cluster.files.length - 3} more`);
      }
    });
  }
  
  // Problems
  if (report.problems && report.problems.length > 0) {
    console.log(chalk.yellow.bold('\n⚠️  Structure Problems:'));
    report.problems.forEach((problem, index) => {
      const severityColor = problem.severity === 'HIGH' ? chalk.red :
                           problem.severity === 'MEDIUM' ? chalk.yellow : chalk.gray;
      
      console.log(`\n  ${index + 1}. ${severityColor(problem.type + ' (' + problem.severity + ')')}`);
      console.log(`     ${problem.description}`);
      
      if (problem.suggestedFix) {
        console.log(`     Suggested: ${problem.suggestedFix.action} → ${problem.suggestedFix.details || problem.suggestedFix.targetPath}`);
      }
    });
  }
}

async function displayFileMappings(report) {
  console.log(chalk.cyan.bold('\n📄 File Mappings\n'));
  
  if (!report.fileMappings || report.fileMappings.length === 0) {
    console.log(chalk.yellow('No file mappings found.'));
    return;
  }
  
  const { viewFilter } = await inquirer.prompt([
    {
      type: 'list',
      name: 'viewFilter',
      message: 'Filter mappings by:',
      choices: [
        { name: '📋 All mappings', value: 'all' },
        { name: '🔴 High risk only', value: 'high' },
        { name: '🟡 Medium risk only', value: 'medium' },
        { name: '🟢 Low risk only', value: 'low' },
        { name: '🏗️  Feature moves only', value: 'features' }
      ]
    }
  ]);
  
  let filteredMappings = report.fileMappings;
  
  switch (viewFilter) {
    case 'high':
      filteredMappings = report.fileMappings.filter(m => m.risk === 'HIGH');
      break;
    case 'medium':
      filteredMappings = report.fileMappings.filter(m => m.risk === 'MEDIUM');
      break;
    case 'low':
      filteredMappings = report.fileMappings.filter(m => m.risk === 'LOW');
      break;
    case 'features':
      filteredMappings = report.fileMappings.filter(m => m.proposed.includes('features/'));
      break;
  }
  
  if (filteredMappings.length === 0) {
    console.log(chalk.yellow('No mappings match the filter.'));
    return;
  }
  
  console.log(chalk.gray(`Showing ${filteredMappings.length} of ${report.fileMappings.length} mappings:\n`));
  
  filteredMappings.forEach((mapping, index) => {
    const riskColor = mapping.risk === 'HIGH' ? chalk.red :
                     mapping.risk === 'MEDIUM' ? chalk.yellow : chalk.green;
    
    console.log(chalk.cyan.bold(`${index + 1}. ${path.basename(mapping.current)}`));
    console.log(chalk.gray(`   From: ${mapping.current}`));
    console.log(chalk.gray(`   To:   ${mapping.proposed}`));
    console.log(`   Risk: ${riskColor(mapping.risk)}`);
    console.log(chalk.gray(`   Reason: ${mapping.reason}`));
    console.log('');
  });
}

async function viewStructureAnalytics(cwd, config, structureOptimizer, structureReporter) {
  console.log(chalk.cyan.bold('\n📈 Structure Analytics\n'));
  
  try {
    // Load latest report or analyze fresh
    let report;
    const reportsDir = structureReporter.reportsDir;
    
    try {
      const latestPath = path.join(reportsDir, 'latest.json');
      await fs.access(latestPath);
      const reportContent = await fs.readFile(latestPath, 'utf-8');
      report = JSON.parse(reportContent);
      console.log(chalk.gray('Using latest structure report...'));
    } catch {
      console.log(chalk.gray('No existing report found, analyzing...'));
      report = await structureOptimizer.analyze();
    }
    
    displayStructureAnalytics(report);
    
    // Ask about trends if multiple reports exist
    try {
      const files = await fs.readdir(reportsDir);
      const reportFiles = files.filter(f => f.endsWith('.json') && f !== 'latest.json');
      
      if (reportFiles.length > 1) {
        const { viewTrends } = await inquirer.prompt([
          {
            type: 'confirm',
            name: 'viewTrends',
            message: 'View trends across multiple reports?',
            default: false
          }
        ]);
        
        if (viewTrends) {
          await displayStructureTrends(reportsDir, reportFiles);
        }
      }
    } catch (error) {
      // Ignore if can't read trends
    }
    
  } catch (error) {
    console.log(chalk.red(`Error loading analytics: ${error.message}`));
  }
}

function displayStructureAnalytics(report) {
  console.log(chalk.cyan.bold('\n📊 Structure Health\n'));
  
  const modularity = parseFloat(report.currentMetrics.modularityScore || 0);
  const avgDepth = parseFloat(report.currentMetrics.averageImportDepth || 0);
  const problemCount = report.metadata.problemsFound || 0;
  const totalFiles = report.metadata.totalFiles || 1;
  
  // Health score calculation
  let healthScore = 100;
  
  // Deduct for low modularity
  if (modularity < 0.3) healthScore -= 40;
  else if (modularity < 0.6) healthScore -= 20;
  else if (modularity < 0.8) healthScore -= 10;
  
  // Deduct for deep imports
  if (avgDepth > 4) healthScore -= 30;
  else if (avgDepth > 3) healthScore -= 20;
  else if (avgDepth > 2.5) healthScore -= 10;
  
  // Deduct for problems
  const problemRatio = problemCount / totalFiles;
  if (problemRatio > 0.3) healthScore -= 30;
  else if (problemRatio > 0.2) healthScore -= 20;
  else if (problemRatio > 0.1) healthScore -= 10;
  
  healthScore = Math.max(0, Math.min(100, healthScore));
  
  // Health visualization
  const healthLevel = healthScore >= 80 ? '🟢 Excellent' :
                     healthScore >= 60 ? '🟡 Good' :
                     healthScore >= 40 ? '🟠 Fair' : '🔴 Poor';
  
  const healthBarLength = 20;
  const filledBars = Math.round((healthScore / 100) * healthBarLength);
  const healthBar = chalk.green('█'.repeat(filledBars)) + 
                   chalk.gray('░'.repeat(healthBarLength - filledBars));
  
  console.log(`Overall Health: ${healthLevel} (${healthScore}%)`);
  console.log(`[${healthBar}]`);
  console.log('');
  
  // Detailed metrics
  const metricsTable = new Table({
    head: ['Metric', 'Value', 'Status'],
    colWidths: [25, 15, 20]
  });
  
  metricsTable.push(
    ['Modularity', modularity.toFixed(2), modularity >= 0.7 ? chalk.green('Good') : 
                                             modularity >= 0.5 ? chalk.yellow('Fair') : chalk.red('Poor')],
    ['Avg Import Depth', avgDepth.toFixed(2), avgDepth <= 2.5 ? chalk.green('Good') : 
                                               avgDepth <= 3.5 ? chalk.yellow('Fair') : chalk.red('Poor')],
    ['Structure Problems', problemCount, problemCount === 0 ? chalk.green('Clean') : 
                                        problemCount <= 5 ? chalk.yellow('Minor') : chalk.red('Many')],
    ['File Distribution', Object.keys(report.currentMetrics.fileDistribution || {}).length, 
      'Directories'],
    ['Cluster Count', report.metadata.clustersDetected || 0, 
      report.metadata.clustersDetected > 0 ? chalk.cyan('Clustered') : chalk.gray('Flat')]
  );
  
  console.log(metricsTable.toString());
  
  // Recommendations
  console.log(chalk.cyan.bold('\n💡 Recommendations:\n'));
  
  const recommendations = [];
  
  if (modularity < 0.6) {
    recommendations.push('• Run structure optimization to improve modularity');
  }
  
  if (avgDepth > 3) {
    recommendations.push('• Consider flattening the directory structure');
  }
  
  if (problemCount > 0) {
    recommendations.push(`• Address ${problemCount} structure problems`);
  }
  
  if (report.metadata.filesToMove > 10) {
    recommendations.push(`• Optimize structure (${report.metadata.filesToMove} files can be better organized)`);
  }
  
  if (recommendations.length === 0) {
    console.log(chalk.green('✅ Your repository structure is in good shape!'));
  } else {
    recommendations.forEach(rec => console.log(chalk.yellow(rec)));
  }
  
  // File distribution insights
  if (report.currentMetrics.fileDistribution) {
    console.log(chalk.cyan.bold('\n📁 Distribution Insights:'));
    
    const distributions = Object.entries(report.currentMetrics.fileDistribution)
      .sort((a, b) => b[1] - a[1]);
    
    const topDir = distributions[0];
    if (topDir && topDir[1] > totalFiles * 0.4) {
      console.log(chalk.yellow(`⚠️  Top directory "${topDir[0]}" contains ${Math.round((topDir[1]/totalFiles)*100)}% of files`));
      console.log(chalk.gray('  Consider splitting into logical subdirectories'));
    }
    
    // Check for many small directories
    const smallDirs = distributions.filter(([dir, count]) => count < 3);
    if (smallDirs.length > 5) {
      console.log(chalk.yellow(`⚠️  ${smallDirs.length} directories have less than 3 files`));
      console.log(chalk.gray('  Consider consolidating related files'));
    }
  }
}

async function displayStructureTrends(reportsDir, reportFiles) {
  console.log(chalk.cyan.bold('\n📈 Structure Trends\n'));
  
  // Load last 5 reports
  const recentFiles = reportFiles
    .sort()
    .reverse()
    .slice(0, 5);
  
  const reports = [];
  
  for (const file of recentFiles) {
    try {
      const content = await fs.readFile(path.join(reportsDir, file), 'utf-8');
      const report = JSON.parse(content);
      reports.push({
        date: new Date(report.metadata.generatedAt || file.match(/\d+/)?.[0] || Date.now()),
        report: report
      });
    } catch (error) {
      // Skip invalid reports
    }
  }
  
  if (reports.length < 2) {
    console.log(chalk.yellow('Need at least 2 reports to show trends.'));
    return;
  }
  
  // Sort by date
  reports.sort((a, b) => a.date - b.date);
  
  const trendTable = new Table({
    head: ['Date', 'Files', 'Modularity', 'Problems', 'Avg Depth'],
    colWidths: [20, 10, 12, 12, 12]
  });
  
  reports.forEach(({ date, report }) => {
    const modularity = parseFloat(report.currentMetrics.modularityScore || 0);
    const problems = report.metadata.problemsFound || 0;
    const depth = parseFloat(report.currentMetrics.averageImportDepth || 0);
    
    trendTable.push([
      date.toLocaleDateString(),
      report.metadata.totalFiles || 0,
      modularity.toFixed(2),
      problems,
      depth.toFixed(2)
    ]);
  });
  
  console.log(trendTable.toString());
  
  // Calculate improvements
  const first = reports[0];
  const last = reports[reports.length - 1];
  
  const modularityChange = parseFloat(last.report.currentMetrics.modularityScore || 0) - 
                          parseFloat(first.report.currentMetrics.modularityScore || 0);
  const problemChange = (last.report.metadata.problemsFound || 0) - 
                       (first.report.metadata.problemsFound || 0);
  const depthChange = parseFloat(last.report.currentMetrics.averageImportDepth || 0) - 
                     parseFloat(first.report.currentMetrics.averageImportDepth || 0);
  
  console.log(chalk.cyan.bold('\n📊 Trend Analysis:'));
  
  if (modularityChange > 0.1) {
    console.log(chalk.green(`✅ Modularity improved by ${modularityChange.toFixed(2)}`));
  } else if (modularityChange < -0.1) {
    console.log(chalk.red(`❌ Modularity decreased by ${Math.abs(modularityChange).toFixed(2)}`));
  }
  
  if (problemChange < 0) {
    console.log(chalk.green(`✅ ${Math.abs(problemChange)} fewer structure problems`));
  } else if (problemChange > 0) {
    console.log(chalk.red(`❌ ${problemChange} more structure problems`));
  }
  
  if (depthChange < -0.5) {
    console.log(chalk.green(`✅ Import depth reduced by ${Math.abs(depthChange).toFixed(2)}`));
  } else if (depthChange > 0.5) {
    console.log(chalk.red(`❌ Import depth increased by ${depthChange.toFixed(2)}`));
  }
}

async function displayStructureDetails(report) {
  console.log(chalk.cyan.bold('\n🔍 Detailed Structure Analysis\n'));
  
  const { detailType } = await inquirer.prompt([
    {
      type: 'list',
      name: 'detailType',
      message: 'What details would you like to see?',
      choices: [
        { name: '📁 File distribution analysis', value: 'distribution' },
        { name: '🎯 Cluster analysis', value: 'clusters' },
        { name: '⚠️  Problem details', value: 'problems' },
        { name: '📄 Proposed file moves', value: 'moves' },
        { name: '↩️  Back', value: 'back' }
      ]
    }
  ]);
  
  if (detailType === 'back') {
    return;
  }
  
  switch (detailType) {
    case 'distribution':
      displayDistributionDetails(report);
      break;
    case 'clusters':
      displayClusterDetails(report);
      break;
    case 'problems':
      displayProblemDetails(report);
      break;
    case 'moves':
      displayFileMappings(report);
      break;
  }
}

function displayDistributionDetails(report) {
  console.log(chalk.cyan.bold('\n📁 File Distribution Analysis\n'));
  
  if (!report.currentMetrics.fileDistribution) {
    console.log(chalk.yellow('No distribution data available.'));
    return;
  }
  
  const distributions = Object.entries(report.currentMetrics.fileDistribution)
    .sort((a, b) => b[1] - a[1]);
  
  const totalFiles = report.metadata.totalFiles || 1;
  
  console.log(chalk.gray(`Total files: ${totalFiles}\n`));
  
  distributions.forEach(([dir, count]) => {
    const percentage = ((count / totalFiles) * 100).toFixed(1);
    const barLength = 30;
    const barFill = Math.round((count / totalFiles) * barLength);
    const bar = '█'.repeat(barFill) + '░'.repeat(barLength - barFill);
    
    console.log(`${dir.padEnd(20)} ${bar} ${count.toString().padStart(3)} (${percentage}%)`);
  });
  
  // Analysis
  console.log(chalk.cyan.bold('\n📊 Analysis:'));
  
  const topDir = distributions[0];
  if (topDir && topDir[1] > totalFiles * 0.5) {
    console.log(chalk.yellow(`⚠️  Directory "${topDir[0]}" is dominant (${Math.round((topDir[1]/totalFiles)*100)}% of files)`));
    console.log(chalk.gray('  Consider splitting into feature-based subdirectories'));
  }
  
  const leafDirs = distributions.filter(([dir]) => dir.split('/').length > 2);
  if (leafDirs.length > distributions.length * 0.5) {
    console.log(chalk.yellow('⚠️  Deep directory structure detected'));
    console.log(chalk.gray('  Consider flattening to reduce import depth'));
  }
}

function displayClusterDetails(report) {
  console.log(chalk.cyan.bold('\n🎯 Cluster Analysis\n'));
  
  if (!report.clusters || report.clusters.length === 0) {
    console.log(chalk.yellow('No clusters detected.'));
    return;
  }
  
  // Sort clusters by cohesion (descending)
  const sortedClusters = [...report.clusters].sort((a, b) => b.cohesion - a.cohesion);
  
  console.log(chalk.gray(`Detected ${sortedClusters.length} clusters\n`));
  
  sortedClusters.forEach((cluster, index) => {
    const cohesionColor = cluster.cohesion > 0.7 ? chalk.green :
                         cluster.cohesion > 0.4 ? chalk.yellow : chalk.red;
    
    const couplingColor = cluster.coupling < 0.3 ? chalk.green :
                         cluster.coupling < 0.6 ? chalk.yellow : chalk.red;
    
    console.log(chalk.cyan.bold(`${index + 1}. ${cluster.id} (${cluster.type})`));
    console.log(`   Cohesion: ${cohesionColor(cluster.cohesion.toFixed(2))}`);
    console.log(`   Coupling: ${couplingColor(cluster.coupling.toFixed(2))}`);
    console.log(`   Files: ${cluster.files.length}`);
    
    // Show common patterns in file names
    const commonWords = findCommonWords(cluster.files.map(f => path.basename(f)));
    if (commonWords.length > 0) {
      console.log(chalk.gray(`   Common patterns: ${commonWords.join(', ')}`));
    }
    
    // Show directory distribution
    const dirs = new Set(cluster.files.map(f => path.dirname(f)));
    if (dirs.size > 1) {
      console.log(chalk.yellow(`   Spread across ${dirs.size} directories`));
    }
    
    console.log('');
  });
  
  // Overall cluster analysis
  const avgCohesion = sortedClusters.reduce((sum, c) => sum + c.cohesion, 0) / sortedClusters.length;
  const avgCoupling = sortedClusters.reduce((sum, c) => sum + c.coupling, 0) / sortedClusters.length;
  
  console.log(chalk.cyan.bold('📊 Cluster Health:'));
  console.log(chalk.gray(`Average cohesion: ${avgCohesion.toFixed(2)}`));
  console.log(chalk.gray(`Average coupling: ${avgCoupling.toFixed(2)}`));
  
  if (avgCohesion < 0.5) {
    console.log(chalk.yellow('⚠️  Low average cohesion - files within clusters are not strongly related'));
  }
  
  if (avgCoupling > 0.5) {
    console.log(chalk.yellow('⚠️  High average coupling - clusters depend heavily on external files'));
  }
}

function findCommonWords(strings) {
  if (!strings || strings.length === 0) return [];
  
  const wordCount = {};
  
  strings.forEach(str => {
    // Split by common separators and camelCase
    const words = str
      .replace(/[._-]/g, ' ')
      .replace(/([A-Z])/g, ' $1')
      .toLowerCase()
      .split(/\s+/)
      .filter(word => word.length > 2);
    
    words.forEach(word => {
      wordCount[word] = (wordCount[word] || 0) + 1;
    });
  });
  
  // Return words that appear in at least 30% of strings
  const threshold = strings.length * 0.3;
  return Object.entries(wordCount)
    .filter(([word, count]) => count >= threshold)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([word]) => word);
}

function displayProblemDetails(report) {
  console.log(chalk.cyan.bold('\n⚠️  Structure Problem Details\n'));
  
  if (!report.problems || report.problems.length === 0) {
    console.log(chalk.green('✅ No structure problems found!'));
    return;
  }
  
  // Group problems by type
  const problemsByType = {};
  report.problems.forEach(problem => {
    if (!problemsByType[problem.type]) {
      problemsByType[problem.type] = [];
    }
    problemsByType[problem.type].push(problem);
  });
  
  Object.entries(problemsByType).forEach(([type, problems]) => {
    console.log(chalk.yellow.bold(`\n${type} (${problems.length}):`));
    
    problems.forEach((problem, index) => {
      const severityIcon = problem.severity === 'HIGH' ? '🔴' :
                          problem.severity === 'MEDIUM' ? '🟡' : '🔵';
      
      console.log(`\n  ${severityIcon} ${problem.description}`);
      
      if (problem.files && problem.files.length > 0) {
        console.log(chalk.gray('  Affected files:'));
        problem.files.slice(0, 3).forEach(file => {
          console.log(chalk.gray(`    • ${file}`));
        });
        
        if (problem.files.length > 3) {
          console.log(chalk.gray(`    • ... and ${problem.files.length - 3} more`));
        }
      }
      
      if (problem.suggestedFix) {
        console.log(chalk.green('  Suggested fix:'));
        console.log(chalk.gray(`    ${problem.suggestedFix.action}: ${problem.suggestedFix.details || problem.suggestedFix.targetPath}`));
        console.log(chalk.gray(`    Confidence: ${(problem.suggestedFix.confidence * 100).toFixed(0)}%`));
      }
    });
  });
  
  // Summary
  console.log(chalk.cyan.bold('\n📊 Problem Summary:'));
  
  const highPriority = report.problems.filter(p => p.severity === 'HIGH').length;
  const mediumPriority = report.problems.filter(p => p.severity === 'MEDIUM').length;
  const lowPriority = report.problems.filter(p => p.severity === 'LOW').length;
  
  console.log(chalk.gray(`High priority: ${highPriority}`));
  console.log(chalk.gray(`Medium priority: ${mediumPriority}`));
  console.log(chalk.gray(`Low priority: ${lowPriority}`));
  
  if (highPriority > 0) {
    console.log(chalk.red(`\n⚠️  ${highPriority} high priority issues need attention`));
  }
}

async function runConfigUI(config) {
  console.log(chalk.cyan.bold('\n⚙️  Configuration\n'));
  
  const { configAction } = await inquirer.prompt([
    {
      type: 'list',
      name: 'configAction',
      message: 'Configuration options:',
      choices: [
        { name: '📋 View current configuration', value: 'view' },
        { name: '⚙️  Configure structure analysis', value: 'structure' },
        { name: '🔧 Configure dead code analysis', value: 'analysis' },
        { name: '↩️  Back', value: 'back' }
      ]
    }
  ]);
  
  if (configAction === 'back') {
    return;
  }
  
  switch (configAction) {
    case 'view':
      displayFullConfig(config);
      break;
    case 'structure':
      await configureStructureSettings(config);
      break;
    case 'analysis':
      await configureAnalysisSettings(config);
      break;
  }
}

function displayFullConfig(config) {
  const configTable = new Table({
    head: ['Setting', 'Value'],
    colWidths: [30, 50]
  });
  
  // Helper function to display nested objects
  function addConfigEntries(obj, prefix = '') {
    Object.entries(obj).forEach(([key, value]) => {
      const fullKey = prefix + key;
      
      if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
        addConfigEntries(value, `${fullKey}.`);
      } else if (Array.isArray(value)) {
        configTable.push([fullKey, value.join(', ')]);
      } else {
        configTable.push([fullKey, String(value)]);
      }
    });
  }
  
  addConfigEntries(config);
  
  console.log(configTable.toString());
  
  const configPath = path.join(__dirname, '../config/defaults.js');
  console.log(chalk.gray(`\nConfig file: ${configPath}`));
}

async function configureStructureSettings(config) {
  console.log(chalk.cyan.bold('\n⚙️  Structure Analysis Configuration\n'));
  
  // Ensure structure config exists
  if (!config.structure) {
    config.structure = {
      enabled: true,
      minFilesForAnalysis: 10,
      clusterDetection: {
        algorithm: 'similarity',
        minSimilarity: 0.6,
        minClusterSize: 2,
        maxClusterSize: 20
      },
      problemDetection: {
        featureSplit: { enabled: true, maxDirectories: 2, minFiles: 3 },
        layerViolations: { enabled: true },
        utilitySprawl: { enabled: true, usageThreshold: 0.3 },
        godFolders: { enabled: true, maxFiles: 20, minCohesion: 0.3 }
      },
      optimization: {
        createFeatures: true,
        featuresPath: 'src/features',
        createShared: true,
        sharedPath: 'src/shared',
        backup: true,
        updateImports: true,
        dryRunByDefault: true
      }
    };
  }
  
  const { structureSetting } = await inquirer.prompt([
    {
      type: 'list',
      name: 'structureSetting',
      message: 'Which setting would you like to configure?',
      choices: [
        { name: '📊 Enable/disable structure analysis', value: 'enabled' },
        { name: '🎯 Cluster detection settings', value: 'clustering' },
        { name: '⚠️  Problem detection settings', value: 'problems' },
        { name: '🔄 Optimization settings', value: 'optimization' },
        { name: '↩️  Back', value: 'back' }
      ]
    }
  ]);
  
  if (structureSetting === 'back') {
    return;
  }
  
  switch (structureSetting) {
    case 'enabled':
      await configureEnabledSettings(config.structure);
      break;
    case 'clustering':
      await configureClusteringSettings(config.structure);
      break;
    case 'problems':
      await configureProblemDetectionSettings(config.structure);
      break;
    case 'optimization':
      await configureOptimizationSettings(config.structure);
      break;
  }
  
  console.log(chalk.green('\n✅ Configuration updated!'));
  
  // Ask if user wants to save to file
  const { saveToFile } = await inquirer.prompt([
    {
      type: 'confirm',
      name: 'saveToFile',
      message: 'Save configuration to file?',
      default: false
    }
  ]);
  
  if (saveToFile) {
    await saveConfigToFile(config);
  }
}

async function configureEnabledSettings(structureConfig) {
  const answers = await inquirer.prompt([
    {
      type: 'confirm',
      name: 'enabled',
      message: 'Enable structure analysis?',
      default: structureConfig.enabled !== false
    },
    {
      type: 'number',
      name: 'minFiles',
      message: 'Minimum files for analysis:',
      default: structureConfig.minFilesForAnalysis || 10,
      validate: value => value > 0 || 'Must be positive'
    }
  ]);
  
  structureConfig.enabled = answers.enabled;
  structureConfig.minFilesForAnalysis = answers.minFiles;
}

async function configureClusteringSettings(structureConfig) {
  if (!structureConfig.clusterDetection) {
    structureConfig.clusterDetection = {};
  }
  
  const answers = await inquirer.prompt([
    {
      type: 'list',
      name: 'algorithm',
      message: 'Clustering algorithm:',
      choices: [
        { name: 'Similarity-based (fast)', value: 'similarity' },
        { name: 'Import-graph based (accurate)', value: 'graph' }
      ],
      default: structureConfig.clusterDetection.algorithm || 'similarity'
    },
    {
      type: 'number',
      name: 'minSimilarity',
      message: 'Minimum similarity for clustering (0-1):',
      default: structureConfig.clusterDetection.minSimilarity || 0.6,
      validate: value => value >= 0 && value <= 1 || 'Must be between 0 and 1'
    },
    {
      type: 'number',
      name: 'minClusterSize',
      message: 'Minimum cluster size:',
      default: structureConfig.clusterDetection.minClusterSize || 2,
      validate: value => value >= 2 || 'Must be at least 2'
    },
    {
      type: 'number',
      name: 'maxClusterSize',
      message: 'Maximum cluster size:',
      default: structureConfig.clusterDetection.maxClusterSize || 20,
      validate: value => value >= 5 || 'Must be at least 5'
    }
  ]);
  
  Object.assign(structureConfig.clusterDetection, answers);
}

async function configureProblemDetectionSettings(structureConfig) {
  if (!structureConfig.problemDetection) {
    structureConfig.problemDetection = {};
  }
  
  console.log(chalk.yellow('\n⚠️  Problem Detection Settings\n'));
  
  const answers = await inquirer.prompt([
    {
      type: 'confirm',
      name: 'featureSplitEnabled',
      message: 'Detect feature split (files of same feature in different directories)?',
      default: structureConfig.problemDetection.featureSplit?.enabled !== false
    },
    {
      type: 'number',
      name: 'featureSplitMaxDirs',
      message: 'Maximum directories before flagging as feature split:',
      default: structureConfig.problemDetection.featureSplit?.maxDirectories || 2,
      when: answers => answers.featureSplitEnabled,
      validate: value => value >= 1 || 'Must be at least 1'
    },
    {
      type: 'confirm',
      name: 'layerViolationsEnabled',
      message: 'Detect layer violations (e.g., UI importing domain)?',
      default: structureConfig.problemDetection.layerViolations?.enabled !== false
    },
    {
      type: 'confirm',
      name: 'utilitySprawlEnabled',
      message: 'Detect utility sprawl (utils used everywhere)?',
      default: structureConfig.problemDetection.utilitySprawl?.enabled !== false
    },
    {
      type: 'number',
      name: 'utilityThreshold',
      message: 'Utility usage threshold (0-1):',
      default: structureConfig.problemDetection.utilitySprawl?.usageThreshold || 0.3,
      when: answers => answers.utilitySprawlEnabled,
      validate: value => value >= 0 && value <= 1 || 'Must be between 0 and 1'
    },
    {
      type: 'confirm',
      name: 'godFoldersEnabled',
      message: 'Detect god folders (too many files, low cohesion)?',
      default: structureConfig.problemDetection.godFolders?.enabled !== false
    },
    {
      type: 'number',
      name: 'godFolderMaxFiles',
      message: 'Maximum files in folder before flagging:',
      default: structureConfig.problemDetection.godFolders?.maxFiles || 20,
      when: answers => answers.godFoldersEnabled,
      validate: value => value >= 5 || 'Must be at least 5'
    }
  ]);
  
  // Update config
  structureConfig.problemDetection.featureSplit = {
    enabled: answers.featureSplitEnabled,
    maxDirectories: answers.featureSplitMaxDirs || 2,
    minFiles: structureConfig.problemDetection.featureSplit?.minFiles || 3
  };
  
  structureConfig.problemDetection.layerViolations = {
    enabled: answers.layerViolationsEnabled
  };
  
  structureConfig.problemDetection.utilitySprawl = {
    enabled: answers.utilitySprawlEnabled,
    usageThreshold: answers.utilityThreshold || 0.3
  };
  
  structureConfig.problemDetection.godFolders = {
    enabled: answers.godFoldersEnabled,
    maxFiles: answers.godFolderMaxFiles || 20,
    minCohesion: structureConfig.problemDetection.godFolders?.minCohesion || 0.3
  };
}

async function configureOptimizationSettings(structureConfig) {
  if (!structureConfig.optimization) {
    structureConfig.optimization = {};
  }
  
  console.log(chalk.green('\n🔄 Optimization Settings\n'));
  
  const answers = await inquirer.prompt([
    {
      type: 'confirm',
      name: 'createFeatures',
      message: 'Create feature directories during optimization?',
      default: structureConfig.optimization.createFeatures !== false
    },
    {
      type: 'input',
      name: 'featuresPath',
      message: 'Path for feature directories:',
      default: structureConfig.optimization.featuresPath || 'src/features',
      when: answers => answers.createFeatures,
      validate: value => value.length > 0 || 'Path cannot be empty'
    },
    {
      type: 'confirm',
      name: 'createShared',
      message: 'Create shared directory for utilities?',
      default: structureConfig.optimization.createShared !== false
    },
    {
      type: 'input',
      name: 'sharedPath',
      message: 'Path for shared directory:',
      default: structureConfig.optimization.sharedPath || 'src/shared',
      when: answers => answers.createShared,
      validate: value => value.length > 0 || 'Path cannot be empty'
    },
    {
      type: 'confirm',
      name: 'backup',
      message: 'Create backup before making changes?',
      default: structureConfig.optimization.backup !== false
    },
    {
      type: 'confirm',
      name: 'updateImports',
      message: 'Update import statements automatically?',
      default: structureConfig.optimization.updateImports !== false
    },
    {
      type: 'confirm',
      name: 'dryRunByDefault',
      message: 'Default to dry-run mode?',
      default: structureConfig.optimization.dryRunByDefault !== false
    }
  ]);
  
  Object.assign(structureConfig.optimization, answers);
}

async function configureAnalysisSettings(config) {
  console.log(chalk.cyan.bold('\n🔧 Dead Code Analysis Configuration\n'));
  
  const { analysisSetting } = await inquirer.prompt([
    {
      type: 'list',
      name: 'analysisSetting',
      message: 'Which setting would you like to configure?',
      choices: [
        { name: '📁 File patterns to ignore', value: 'ignore' },
        { name: '🔍 Analysis depth and scope', value: 'depth' },
        { name: '⚡ Performance settings', value: 'performance' },
        { name: '↩️  Back', value: 'back' }
      ]
    }
  ]);
  
  if (analysisSetting === 'back') {
    return;
  }
  
  // Note: This is a simplified configuration interface
  console.log(chalk.yellow('\n⚠️  Advanced analysis configuration requires editing config file directly.'));
  console.log(chalk.gray('Config file location: config/defaults.js'));
  
  const configPath = path.join(__dirname, '../config/defaults.js');
  console.log(chalk.gray(`\nFull path: ${configPath}`));
  
  const { openConfig } = await inquirer.prompt([
    {
      type: 'confirm',
      name: 'openConfig',
      message: 'Open configuration file for editing?',
      default: false
    }
  ]);
  
  if (openConfig) {
    console.log(chalk.gray('\nOpening config file...'));
    // Note: In a real implementation, you might open the file in an editor
    console.log(chalk.gray('Please edit the file manually.'));
  }
}

async function saveConfigToFile(config) {
  const configPath = path.join(__dirname, '../config/defaults.js');
  
  try {
    // Read current defaults
    let defaultsContent = await fs.readFile(configPath, 'utf-8');
    
    // Simple approach: Just show where to make changes
    console.log(chalk.yellow('\n⚠️  Manual configuration update required.'));
    console.log(chalk.gray('Please update the structure section in config/defaults.js:'));
    
    console.log(chalk.cyan('\nCurrent structure config to add:'));
    console.log(JSON.stringify(config.structure, null, 2));
    
  } catch (error) {
    console.log(chalk.red(`Error reading config file: ${error.message}`));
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

module.exports = { startInteractiveUI };