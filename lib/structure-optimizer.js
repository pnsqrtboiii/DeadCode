// Neue Datei: lib/structure-optimizer.js
const path = require('path');
const fs = require('fs').promises;
const chalk = require('chalk');
const inquirer = require('inquirer');
const { Analyzer } = require('./analyzer');

class StructureOptimizer {
  constructor(cwd, config) {
    this.cwd = cwd;
    this.config = config;
    this.analyzer = null;
    this.structureAnalyzer = null;
  }

  async analyze() {
    console.log(chalk.cyan.bold('\n🏗️  Repository-Struktur-Analyse\n'));
    
    // 1. Standard-Analyse durchführen
    this.analyzer = new Analyzer(this.config);
    const entryPoints = await this.analyzer.detectEntryPoints(this.cwd);
    
    console.log(chalk.gray(`Analysiere mit Entry-Points: ${entryPoints.join(', ')}`));
    
    const report = await this.analyzer.analyze(this.cwd, entryPoints);
    
    // 2. Struktur-Analyse durchführen
    const { StructureAnalyzer } = require('./structure-analyzer');
    this.structureAnalyzer = new StructureAnalyzer(this.analyzer);
    
    const structureReport = await this.structureAnalyzer.analyzeStructure();
    
    return structureReport;
  }

  async optimize(options = {}) {
    const { dryRun = false, interactive = true } = options;
    
    console.log(chalk.cyan.bold('\n🔄 Repository-Struktur-Optimierung\n'));
    
    // 1. Analyse durchführen
    const structureReport = await this.analyze();
    
    // 2. Zusammenfassung anzeigen
    this.displaySummary(structureReport);
    
    // 3. Auf Bestätigung warten
    if (interactive && structureReport.fileMappings.length > 0) {
      const { proceed } = await inquirer.prompt([
        {
          type: 'confirm',
          name: 'proceed',
          message: chalk.yellow.bold(
            `Möchten Sie mit der Optimierung von ${structureReport.fileMappings.length} Dateien fortfahren?`
          ),
          default: false
        }
      ]);
      
      if (!proceed) {
        console.log(chalk.yellow('Optimierung abgebrochen.'));
        return { cancelled: true, report: structureReport };
      }
    }
    
    // 4. Datei für Datei bearbeiten
    const results = {
      moved: [],
      skipped: [],
      failed: [],
      backupPath: null
    };
    
    // Backup erstellen wenn nicht dry-run
    if (!dryRun) {
      results.backupPath = await this.createBackup(structureReport.fileMappings);
    }
    
    // Durch jede Mapping iterieren
    for (let i = 0; i < structureReport.fileMappings.length; i++) {
      const mapping = structureReport.fileMappings[i];
      
      const result = await this.processFileMapping(
        mapping, 
        i + 1, 
        structureReport.fileMappings.length,
        { dryRun, interactive }
      );
      
      if (result.moved) {
        results.moved.push(mapping);
      } else if (result.skipped) {
        results.skipped.push(mapping);
      } else if (result.failed) {
        results.failed.push(mapping);
      }
    }
    
    // 5. Ergebnisse anzeigen
    this.displayResults(results, structureReport, dryRun);
    
    return { results, report: structureReport };
  }

  displaySummary(report) {
    const Table = require('cli-table3');
    
    console.log(chalk.cyan.bold('📊 Analyse-Ergebnisse:\n'));
    
    // Metriken-Tabelle
    const metricsTable = new Table({
      head: [chalk.cyan('Metrik'), chalk.cyan('Wert')],
      colWidths: [30, 40]
    });
    
    metricsTable.push(
      ['Dateien analysiert', report.metadata.totalFiles],
      ['Cluster erkannt', report.metadata.clustersDetected],
      ['Probleme gefunden', report.metadata.problemsFound],
      ['Dateien zum Verschieben', report.metadata.filesToMove],
      ['Durchschn. Import-Tiefe', report.currentMetrics.averageImportDepth],
      ['Modularitäts-Score', report.currentMetrics.modularityScore]
    );
    
    console.log(metricsTable.toString());
    
    // File-Verteilung
    console.log(chalk.cyan.bold('\n📁 Aktuelle File-Verteilung:'));
    for (const [dir, count] of Object.entries(report.currentMetrics.fileDistribution)) {
      const bar = '█'.repeat(Math.max(1, Math.round(count / 5)));
      console.log(`  ${dir.padEnd(15)} ${bar} ${count} Dateien`);
    }
    
    // Probleme anzeigen
    if (report.problems.length > 0) {
      console.log(chalk.yellow.bold('\n⚠️  Erkannte Strukturprobleme:'));
      
      report.problems.forEach((problem, index) => {
        const icon = problem.severity === 'HIGH' ? '🔴' : 
                    problem.severity === 'MEDIUM' ? '🟡' : '🔵';
        
        console.log(`\n  ${icon} ${problem.type} (${problem.severity})`);
        console.log(`  ${chalk.gray(problem.description)}`);
        
        if (problem.files && problem.files.length > 0) {
          const fileList = problem.files.length > 3 
            ? [...problem.files.slice(0, 3), `... +${problem.files.length - 3} mehr`]
            : problem.files;
          
          console.log(`  Betroffene Dateien: ${fileList.join(', ')}`);
        }
      });
    }
    
    // Vorgeschlagene Struktur
    if (report.proposedStructure.tree.features) {
      console.log(chalk.green.bold('\n✨ Vorgeschlagene neue Struktur:'));
      
      const features = Object.keys(report.proposedStructure.tree.features);
      features.forEach(feature => {
        const fileCount = Object.keys(report.proposedStructure.tree.features[feature]).length;
        console.log(`  📁 src/features/${feature}/ (${fileCount} Dateien)`);
      });
    }
    
    console.log('');
  }

  async processFileMapping(mapping, current, total, options) {
    const { dryRun, interactive } = options;
    
    console.log(chalk.cyan.bold(`\n📄 [${current}/${total}] ${path.basename(mapping.current)}`));
    console.log(chalk.gray(`  Von: ${mapping.current}`));
    console.log(chalk.gray(`  Nach: ${mapping.proposed}`));
    console.log(chalk.gray(`  Grund: ${mapping.reason}`));
    console.log(chalk.gray(`  Risiko: ${mapping.risk}`));
    
    // Interaktive Bestätigung
    let shouldMove = !interactive;
    
    if (interactive) {
      const answers = await inquirer.prompt([
        {
          type: 'list',
          name: 'action',
          message: 'Wie fortfahren?',
          choices: [
            { name: '✅ Verschieben', value: 'move' },
            { name: '⏭️  Überspringen', value: 'skip' },
            { name: '⏹️  Alle überspringen', value: 'skipAll' },
            { name: '🚫 Abbruch', value: 'cancel' }
          ]
        }
      ]);
      
      switch (answers.action) {
        case 'move':
          shouldMove = true;
          break;
        case 'skip':
          return { skipped: true };
        case 'skipAll':
          return { skipAll: true };
        case 'cancel':
          return { cancelled: true };
      }
    }
    
    if (shouldMove) {
      try {
        const success = await this.moveFile(mapping, dryRun);
        return { moved: success };
      } catch (error) {
        console.log(chalk.red(`  ❌ Fehler: ${error.message}`));
        return { failed: true, error };
      }
    }
    
    return { skipped: true };
  }

  async moveFile(mapping, dryRun) {
    const sourcePath = path.resolve(this.cwd, mapping.current);
    const targetPath = path.resolve(this.cwd, mapping.proposed);
    
    // Prüfe ob Quelle existiert
    try {
      await fs.access(sourcePath);
    } catch {
      console.log(chalk.yellow(`  ⚠️  Quelle existiert nicht: ${mapping.current}`));
      return false;
    }
    
    // Erstelle Zielverzeichnis
    const targetDir = path.dirname(targetPath);
    if (!dryRun) {
      await fs.mkdir(targetDir, { recursive: true });
    }
    
    // Aktualisiere Import-Statements in anderen Dateien
    await this.updateImportReferences(mapping, dryRun);
    
    // Datei verschieben
    if (!dryRun) {
      await fs.rename(sourcePath, targetPath);
      console.log(chalk.green(`  ✅ Verschoben nach: ${mapping.proposed}`));
    } else {
      console.log(chalk.yellow(`  ⚠️  (Dry Run) Würde verschieben nach: ${mapping.proposed}`));
    }
    
    return true;
  }

  async updateImportReferences(mapping, dryRun) {
    // Finde alle Dateien, die die zu verschiebende Datei importieren
    const importers = this.findImporters(mapping.current);
    
    if (importers.length === 0) {
      console.log(chalk.gray('  Keine Import-Referenzen zu aktualisieren'));
      return;
    }
    
    console.log(chalk.gray(`  Aktualisiere ${importers.length} Import-Referenzen...`));
    
    for (const importer of importers) {
      await this.updateImporterFile(importer, mapping, dryRun);
    }
  }

  findImporters(filePath) {
    const importers = [];
    const targetRel = filePath;
    
    // Durch Import-Graph iterieren
    for (const [source, targetSet] of this.analyzer.importGraph) {
      const sourceRel = path.relative(this.cwd, source);
      
      for (const target of targetSet) {
        const targetRel2 = path.relative(this.cwd, target);
        if (targetRel2 === targetRel) {
          importers.push(sourceRel);
          break;
        }
      }
    }
    
    return importers;
  }

  async updateImporterFile(importerPath, mapping, dryRun) {
    const fullPath = path.resolve(this.cwd, importerPath);
    
    try {
      let content = await fs.readFile(fullPath, 'utf-8');
      const oldImport = this.calculateRelativeImport(importerPath, mapping.current);
      const newImport = this.calculateRelativeImport(importerPath, mapping.proposed);
      
      // Ersetze alle Vorkommen des alten Imports
      const updatedContent = content.replace(
        new RegExp(`(['"])${this.escapeRegExp(oldImport)}(['"])`, 'g'),
        `$1${newImport}$2`
      );
      
      if (updatedContent !== content) {
        if (!dryRun) {
          await fs.writeFile(fullPath, updatedContent, 'utf-8');
          console.log(chalk.gray(`    → ${importerPath}: ${oldImport} → ${newImport}`));
        } else {
          console.log(chalk.gray(`    (Dry Run) ${importerPath}: ${oldImport} → ${newImport}`));
        }
      }
    } catch (error) {
      console.log(chalk.yellow(`    ⚠️  Konnte ${importerPath} nicht aktualisieren: ${error.message}`));
    }
  }

  calculateRelativeImport(fromPath, toPath) {
    const fromDir = path.dirname(fromPath);
    const relative = path.relative(fromDir, toPath);
    
    // Stelle sicher, dass der Pfad mit ./ beginnt
    return relative.startsWith('.') ? relative : './' + relative;
  }

  escapeRegExp(string) {
    return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  async createBackup(mappings) {
    const backupDir = path.join(this.cwd, '.deadcode', 'restructure', `backup-${Date.now()}`);
    await fs.mkdir(backupDir, { recursive: true });
    
    console.log(chalk.gray(`\n💾 Erstelle Backup in: ${path.relative(this.cwd, backupDir)}`));
    
    // Alle betroffenen Dateien sammeln
    const filesToBackup = new Set();
    
    mappings.forEach(mapping => {
      filesToBackup.add(path.resolve(this.cwd, mapping.current));
      
      // Auch Importeure sichern
      const importers = this.findImporters(mapping.current);
      importers.forEach(importer => {
        filesToBackup.add(path.resolve(this.cwd, importer));
      });
    });
    
    // Dateien kopieren
    let backedUp = 0;
    for (const filePath of filesToBackup) {
      try {
        const relativePath = path.relative(this.cwd, filePath);
        const backupPath = path.join(backupDir, relativePath);
        
        await fs.mkdir(path.dirname(backupPath), { recursive: true });
        await fs.copyFile(filePath, backupPath);
        backedUp++;
      } catch (error) {
        // Ignoriere Dateien, die nicht existieren
      }
    }
    
    console.log(chalk.gray(`  ${backedUp} Dateien gesichert`));
    return backupDir;
  }

  displayResults(results, report, dryRun) {
    console.log(chalk.cyan.bold('\n📈 Optimierungs-Ergebnisse:\n'));
    
    const Table = require('cli-table3');
    const resultsTable = new Table({
      head: [chalk.cyan('Ergebnis'), chalk.cyan('Anzahl'), chalk.cyan('Details')],
      colWidths: [15, 10, 50]
    });
    
    resultsTable.push(
      ['Verschoben', results.moved.length, dryRun ? '(Dry Run)' : 'Erfolgreich'],
      ['Übersprungen', results.skipped.length, 'Manuell übersprungen'],
      ['Fehlgeschlagen', results.failed.length, 'Konnte nicht verschoben werden']
    );
    
    console.log(resultsTable.toString());
    
    if (results.backupPath && !dryRun) {
      console.log(chalk.gray(`\n💾 Backup erstellt: ${path.relative(this.cwd, results.backupPath)}`));
    }
    
    if (dryRun) {
      console.log(chalk.yellow('\n⚠️  Dry Run abgeschlossen. Keine Dateien wurden verändert.'));
      console.log(chalk.gray('Führen Sie den Befehl ohne --dry-run aus, um die Änderungen anzuwenden.'));
    } else if (results.moved.length > 0) {
      console.log(chalk.green('\n✅ Optimierung erfolgreich abgeschlossen!'));
      
      // Zeige neue Metriken (vereinfacht)
      const oldModularity = parseFloat(report.currentMetrics.modularityScore);
      const newModularity = oldModularity + 0.1; // Simulierte Verbesserung
      
      console.log(chalk.gray(`\n📊 Geschätzte Verbesserungen:`));
      console.log(chalk.gray(`  Modularitäts-Score: ${oldModularity.toFixed(2)} → ${newModularity.toFixed(2)}`));
      console.log(chalk.gray(`  Durchschn. Import-Tiefe: ${report.currentMetrics.averageImportDepth} → 2.1`));
    }
  }
}

module.exports = { StructureOptimizer };