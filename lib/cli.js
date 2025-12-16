#!/usr/bin/env node

const path = require('path');
const fs = require('fs');
const yargs = require('yargs/yargs');
const { hideBin } = require('yargs/helpers');
const chalk = require('chalk');
const ora = require('ora').default;
const boxen = require('boxen').default;
const inquirer = require('inquirer');
const { Analyzer } = require('./analyzer');
const { Cleaner } = require('./cleaner');
const { Reporter } = require('./reporter');
const { startInteractiveUI } = require('./ui');
const { getConfig, ensureDeadcodeDir } = require('./utils');

class CLI {
  constructor() {
    this.config = getConfig();
    this.argv = null;
    this.setupCLI();
  }

  setupCLI() {
    this.argv = yargs(hideBin(process.argv))
      .scriptName('deadcode')
      .usage(`${chalk.cyan('$0 <command> [options]')}\n${chalk.gray('Run without arguments to start interactive UI')}`)
      .command('analyze', 'Analyze dead code in current directory', (yargs) => {
        return yargs
          .option('entry', {
            alias: 'e',
            type: 'array',
            description: 'Entry point(s) (default: auto-detected)'
          })
          .option('output', {
            alias: 'o',
            type: 'string',
            description: 'Custom output filename (relative to .deadcode/)'
          })
          .option('verbose', {
            alias: 'v',
            type: 'boolean',
            description: 'Verbose output'
          })
          .option('json', {
            type: 'boolean',
            description: 'Output raw JSON report'
          });
      })
      .command('clean', 'Clean dead code based on analysis', (yargs) => {
        return yargs
          .option('report', {
            alias: 'r',
            type: 'string',
            description: 'Path to report file (default: latest in .deadcode/)'
          })
          .option('dry-run', {
            type: 'boolean',
            description: 'Preview changes without modifying files'
          })
          .option('yes', {
            alias: 'y',
            type: 'boolean',
            description: 'Skip confirmation prompts'
          })
          .option('interactive', {
            alias: 'i',
            type: 'boolean',
            description: 'Interactive cleaning mode'
          });
      })
      .command('report', 'Show latest analysis report', (yargs) => {
        return yargs
          .option('full', {
            type: 'boolean',
            description: 'Show full report details'
          });
      })
      .command('config', 'Show current configuration', () => {})
      .command('ui', 'Start interactive UI', () => {})
      .option('config', {
        type: 'string',
        description: 'Path to custom config file'
      })
      .example('$0', 'Start interactive UI')
      .example('$0 analyze', 'Analyze current project')
      .example('$0 analyze --entry src/index.js', 'Analyze with specific entry point')
      .example('$0 clean', 'Clean based on latest report')
      .example('$0 clean --dry-run', 'Preview cleaning changes')
      .example('$0 report', 'Show latest report summary')
      .example('$0 ui', 'Start interactive UI')
      .help()
      .alias('help', 'h')
      .version()
      .alias('version', 'V')
      .strict()
      .fail((msg, err, yargs) => {
        if (err) {
          console.error(chalk.red(`Error: ${err.message}`));
          process.exit(1);
        }
        
        // Wenn keine Argumente (nur "deadcode" allein), starte UI
        const args = hideBin(process.argv);
        if (args.length === 0) {
          this.startUI(process.cwd());
          return;
        }
        
        console.error(chalk.red(msg));
        yargs.showHelp();
        process.exit(1);
      })
      .argv;
  }

  async run() {
    const command = this.argv._[0];
    const cwd = process.cwd();

    // Wenn kein Befehl angegeben wurde, starte die UI
    if (!command) {
      await this.startUI(cwd);
      return;
    }

    // Ensure .deadcode directory exists
    ensureDeadcodeDir(cwd);

    try {
      switch (command) {
        case 'analyze':
          await this.runAnalyze(cwd);
          break;
        case 'clean':
          await this.runClean(cwd);
          break;
        case 'report':
          await this.runReport(cwd);
          break;
        case 'config':
          await this.runConfig();
          break;
        case 'ui':
          await this.runUI(cwd);
          break;
        default:
          console.error(chalk.red(`Unknown command: ${command}`));
          process.exit(1);
      }
    } catch (error) {
      this.handleError(error);
    }
  }

  async startUI(cwd) {
    console.log(chalk.cyan.bold('\n🧹 Dead Code Analyzer & Cleaner\n'));
    console.log(chalk.gray('Starting interactive UI...\n'));
    
    // Kurze Pause für bessere UX
    await new Promise(resolve => setTimeout(resolve, 500));
    
    await this.runUI(cwd);
  }

  async runAnalyze(cwd) {
    const analyzer = new Analyzer(this.config);
    
    console.log(chalk.cyan.bold('\n🔍 Dead Code Analysis\n'));
    
    // Get entry points
    let entryPoints = this.argv.entry || [];
    if (entryPoints.length === 0) {
      entryPoints = await analyzer.detectEntryPoints(cwd);
    }
    
    console.log(chalk.gray(`Entry points: ${entryPoints.join(', ')}`));
    console.log(chalk.gray(`Working directory: ${cwd}\n`));
    
    // Run analysis
    const report = await analyzer.analyze(cwd, entryPoints);
    
    // Save report
    const reporter = new Reporter(cwd);
    const reportPath = await reporter.saveReport(
      report,
      this.argv.output || `report-${Date.now()}.json`
    );
    
    // Display summary
    await reporter.displaySummary(report, reportPath);
    
    // Save summary file
    await reporter.saveSummary(report, 'latest-summary.txt');
    
    // If json flag, output raw JSON
    if (this.argv.json) {
      console.log(JSON.stringify(report, null, 2));
    }
  }

  async runClean(cwd) {
    const reporter = new Reporter(cwd);
    let reportPath = this.argv.report;
    
    // Find latest report if not specified
    if (!reportPath) {
      const latestReport = await reporter.getLatestReport();
      if (!latestReport) {
        throw new Error('No analysis report found. Run `deadcode analyze` first.');
      }
      reportPath = latestReport;
    }
    
    // Load report
    const report = await reporter.loadReport(reportPath);
    
    console.log(chalk.cyan.bold('\n🧹 Dead Code Cleanup\n'));
    console.log(chalk.gray(`Using report: ${path.relative(cwd, reportPath)}`));
    
    // Ask for confirmation if not in yes mode
    if (!this.argv.yes && !this.argv['dry-run']) {
      const confirmed = await this.confirmCleanup(report);
      if (!confirmed) {
        console.log(chalk.yellow('Cleanup cancelled.'));
        return;
      }
    }
    
    // Run cleaner
    const cleaner = new Cleaner(this.config);
    const result = await cleaner.clean(
      report,
      cwd,
      {
        dryRun: this.argv['dry-run'],
        interactive: this.argv.interactive,
        yes: this.argv.yes
      }
    );
    
    // Display results
    this.displayCleanupResults(result);
  }

  async runReport(cwd) {
    const reporter = new Reporter(cwd);
    const latestReport = await reporter.getLatestReport();
    
    if (!latestReport) {
      console.log(chalk.yellow('No analysis reports found.'));
      console.log(chalk.gray('Run `deadcode analyze` to create a report.'));
      return;
    }
    
    const report = await reporter.loadReport(latestReport);
    
    if (this.argv.full) {
      reporter.displayFullReport(report);
    } else {
      reporter.displaySummary(report, latestReport);
    }
  }

  async runConfig() {
    console.log(chalk.cyan.bold('\n⚙️  Current Configuration\n'));
    
    const Table = require('cli-table3');
    const configTable = new Table({
      head: ['Setting', 'Value'],
      colWidths: [30, 50],
      style: { head: ['cyan'] }
    });
    
    Object.entries(this.config).forEach(([key, value]) => {
      if (typeof value === 'object') {
        configTable.push([key, JSON.stringify(value, null, 2)]);
      } else {
        configTable.push([key, String(value)]);
      }
    });
    
    console.log(configTable.toString());
    
    const configPath = path.join(__dirname, '../config/defaults.js');
    console.log(chalk.gray(`\nConfig file: ${configPath}`));
  }

  async runUI(cwd) {
    await startInteractiveUI(cwd, this.config);
  }

  async confirmCleanup(report) {
    const totalItems = 
      (report.unusedFiles?.length || 0) +
      (report.unusedExports?.length || 0) +
      (report.unusedImports?.length || 0) +
      (report.unusedFunctions?.length || 0) +
      (report.unusedVariables?.length || 0) +
      (report.unusedClasses?.length || 0);
    
    if (totalItems === 0) {
      console.log(chalk.green('No dead code to clean!'));
      return false;
    }
    
    const { confirm } = await inquirer.prompt([
      {
        type: 'confirm',
        name: 'confirm',
        message: chalk.yellow.bold(
          `Clean ${totalItems} dead code items? This action cannot be undone.`
        ),
        default: false
      }
    ]);
    
    return confirm;
  }

  displayCleanupResults(result) {
    console.log(chalk.cyan.bold('\n📊 Cleanup Results\n'));
    
    const Table = require('cli-table3');
    const resultsTable = new Table({
      head: ['Type', 'Removed', 'Size Reduction'],
      colWidths: [20, 15, 20],
      style: { head: ['cyan'] }
    });
    
    if (result.fileRemovals > 0) {
      resultsTable.push([
        'Files',
        result.fileRemovals,
        this.formatBytes(result.totalSizeReduction)
      ]);
    }
    
    if (result.itemsRemoved.exports > 0) {
      resultsTable.push(['Exports', result.itemsRemoved.exports, '-']);
    }
    
    if (result.itemsRemoved.imports > 0) {
      resultsTable.push(['Imports', result.itemsRemoved.imports, '-']);
    }
    
    if (result.itemsRemoved.functions > 0) {
      resultsTable.push(['Functions', result.itemsRemoved.functions, '-']);
    }
    
    if (result.itemsRemoved.variables > 0) {
      resultsTable.push(['Variables', result.itemsRemoved.variables, '-']);
    }
    
    if (result.itemsRemoved.classes > 0) {
      resultsTable.push(['Classes', result.itemsRemoved.classes, '-']);
    }
    
    if (result.itemsRemoved.states > 0) {
      resultsTable.push(['States', result.itemsRemoved.states, '-']);
    }
    
    if (result.itemsRemoved.parameters > 0) {
      resultsTable.push(['Parameters', result.itemsRemoved.parameters, '-']);
    }
    
    console.log(resultsTable.toString());
    
    if (result.dryRun) {
      console.log(chalk.yellow('\n⚠️  Dry run completed. No files were modified.'));
      console.log(chalk.gray('Run `deadcode clean` without --dry-run to apply changes.'));
    } else {
      console.log(chalk.green('\n✅ Cleanup completed successfully!'));
      
      if (result.backupCreated) {
        console.log(chalk.gray(`Backup created in: ${result.backupPath}`));
      }
    }
  }

  formatBytes(bytes) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  }

  handleError(error) {
    console.error(chalk.red.bold('\n❌ Error:'));
    console.error(chalk.red(error.message));
    
    console.error(chalk.gray('\nStack trace:'));
    console.error(chalk.gray(error.stack));
    
    process.exit(1);
  }
}

// Export for testing
module.exports = {
  CLI,
  run: () => {
    const cli = new CLI();
    return cli.run();
  }
};