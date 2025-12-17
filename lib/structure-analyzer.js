// Neue Datei: lib/structure-analyzer.js
const path = require('path');

class StructureAnalyzer {
  constructor(analyzer) {
    this.analyzer = analyzer;
    this.importGraph = analyzer.importGraph;
    this.fileMap = analyzer.fileMap;
    this.cwd = analyzer.cwd;
    this.stats = {
      clusters: [],
      problems: [],
      fileMappings: []
    };
  }

  async analyzeStructure() {
    console.log('🔍 Analysiere Repository-Struktur...');
    
    // 1. Import-Daten extrahieren
    const importData = this.extractImportData();
    
    // 2. Cluster bilden
    this.stats.clusters = this.detectClusters(importData);
    
    // 3. Strukturprobleme finden
    this.stats.problems = this.detectStructureProblems();
    
    // 4. Optimierte Struktur vorschlagen
    const proposedStructure = this.proposeOptimizedStructure();
    
    // 5. File-Mappings generieren
    this.stats.fileMappings = this.generateFileMappings(proposedStructure);
    
    return {
      metadata: {
        analyzedAt: new Date().toISOString(),
        totalFiles: this.fileMap.size,
        clustersDetected: this.stats.clusters.length,
        problemsFound: this.stats.problems.length,
        filesToMove: this.stats.fileMappings.length
      },
      currentMetrics: this.calculateCurrentMetrics(),
      clusters: this.stats.clusters,
      problems: this.stats.problems,
      proposedStructure: proposedStructure,
      fileMappings: this.stats.fileMappings
    };
  }

  extractImportData() {
    const importData = {
      files: {},
      importWeights: new Map(),
      coImportMatrix: new Map()
    };

    // Datei-Informationen extrahieren
    for (const [filePath, fileData] of this.fileMap) {
      const relativePath = path.relative(this.cwd, filePath);
      const dir = path.dirname(relativePath);
      
      importData.files[relativePath] = {
        path: relativePath,
        directory: dir,
        imports: Array.from(fileData.imports.keys()).map(source => {
          const resolved = this.analyzer.resolveImportPath(source, filePath);
          return resolved ? path.relative(this.cwd, resolved) : null;
        }).filter(Boolean),
        exports: fileData.exports.named.size + 
                 (fileData.exports.default ? 1 : 0) +
                 (fileData.exports.namespace ? 1 : 0),
        references: fileData.references.size
      };
    }

    // Import-Gewichte berechnen
    for (const [source, targetSet] of this.importGraph) {
      const sourceRel = path.relative(this.cwd, source);
      
      for (const target of targetSet) {
        const targetRel = path.relative(this.cwd, target);
        const key = `${sourceRel}->${targetRel}`;
        importData.importWeights.set(key, 
          (importData.importWeights.get(key) || 0) + 1
        );
      }
    }

    return importData;
  }

  detectClusters(importData) {
    // Einfacher Clustering-Algorithmus basierend auf gemeinsamen Imports
    const clusters = [];
    const visited = new Set();
    
    for (const filePath in importData.files) {
      if (visited.has(filePath)) continue;
      
      const file = importData.files[filePath];
      const cluster = {
        id: `cluster-${clusters.length + 1}`,
        files: [filePath],
        cohesion: 0,
        coupling: 0,
        type: 'unknown'
      };
      
      // Finde ähnliche Dateien (gleicher Ordner oder ähnliche Imports)
      for (const otherPath in importData.files) {
        if (filePath === otherPath || visited.has(otherPath)) continue;
        
        const otherFile = importData.files[otherPath];
        const similarity = this.calculateFileSimilarity(file, otherFile);
        
        if (similarity > 0.6) { // 60% Ähnlichkeitsschwelle
          cluster.files.push(otherPath);
          visited.add(otherPath);
        }
      }
      
      if (cluster.files.length > 1) {
        cluster.cohesion = this.calculateClusterCohesion(cluster, importData);
        cluster.coupling = this.calculateClusterCoupling(cluster, importData);
        cluster.type = this.determineClusterType(cluster, importData);
        clusters.push(cluster);
        visited.add(filePath);
      }
    }
    
    return clusters;
  }

  calculateFileSimilarity(fileA, fileB) {
    // Einfache Ähnlichkeitsberechnung basierend auf:
    // 1. Gleicher Ordner?
    // 2. Ähnliche Import-Muster?
    // 3. Ähnliche Dateinamen?
    
    let score = 0;
    
    // Gleicher Ordner = 0.4 Punkte
    if (fileA.directory === fileB.directory) {
      score += 0.4;
    }
    
    // Gemeinsame Imports berechnen
    const importsA = new Set(fileA.imports);
    const importsB = new Set(fileB.imports);
    const commonImports = [...importsA].filter(x => importsB.has(x));
    const importSimilarity = commonImports.length / 
      Math.max(importsA.size, importsB.size) || 0;
    
    score += importSimilarity * 0.4;
    
    // Ähnliche Dateinamen (basierend auf Präfix)
    const nameA = path.basename(fileA.path).split('.')[0];
    const nameB = path.basename(fileB.path).split('.')[0];
    
    if (nameA.includes(nameB) || nameB.includes(nameA)) {
      score += 0.2;
    }
    
    return Math.min(score, 1.0);
  }

  detectStructureProblems() {
    const problems = [];
    
    // 1. Feature-Split erkennen
    this.detectFeatureSplit(problems);
    
    // 2. Layer-Violations erkennen
    this.detectLayerViolations(problems);
    
    // 3. Utility-Sprawl erkennen
    this.detectUtilitySprawl(problems);
    
    // 4. God-Folder erkennen
    this.detectGodFolders(problems);
    
    return problems;
  }

  detectFeatureSplit(problems) {
    // Finde Cluster, deren Dateien über mehrere Ordner verteilt sind
    for (const cluster of this.stats.clusters) {
      const directories = new Set();
      
      cluster.files.forEach(filePath => {
        const dir = path.dirname(filePath);
        directories.add(dir);
      });
      
      if (directories.size > 2) { // Über mehr als 2 Ordner verteilt
        problems.push({
          type: 'FEATURE_SPLIT',
          severity: directories.size > 3 ? 'HIGH' : 'MEDIUM',
          files: cluster.files,
          description: `Feature-Dateien über ${directories.size} verschiedene Ordner verteilt`,
          suggestedFix: {
            action: 'MOVE',
            targetPath: this.suggestFeatureFolder(cluster),
            confidence: 0.8
          }
        });
      }
    }
  }

  suggestFeatureFolder(cluster) {
    // Finde den am häufigsten vorkommenden Ordnernamen
    const dirCounts = {};
    
    cluster.files.forEach(filePath => {
      const dir = path.dirname(filePath);
      const baseName = path.basename(dir).toLowerCase();
      
      // Entferne generische Namen wie 'src', 'lib', 'utils'
      const genericNames = ['src', 'lib', 'libs', 'utils', 'components', 'services'];
      if (!genericNames.includes(baseName)) {
        dirCounts[baseName] = (dirCounts[baseName] || 0) + 1;
      }
    });
    
    // Finde den häufigsten nicht-generischen Namen
    let bestDir = Object.entries(dirCounts)
      .sort((a, b) => b[1] - a[1])[0];
    
    if (bestDir && bestDir[1] > cluster.files.length * 0.3) {
      return `src/features/${bestDir[0]}/`;
    }
    
    // Ansonsten aus Dateinamen ableiten
    const commonPrefix = this.findCommonPrefix(cluster.files.map(f => path.basename(f)));
    if (commonPrefix && commonPrefix.length > 3) {
      return `src/features/${commonPrefix.toLowerCase()}/`;
    }
    
    return `src/features/${cluster.id.replace('cluster-', '')}/`;
  }

  findCommonPrefix(strings) {
    if (!strings || strings.length === 0) return '';
    
    strings.sort();
    const first = strings[0];
    const last = strings[strings.length - 1];
    
    let i = 0;
    while (i < first.length && first.charAt(i) === last.charAt(i)) {
      i++;
    }
    
    const prefix = first.substring(0, i);
    // Nur ganze Wörter zurückgeben
    const lastSpace = prefix.lastIndexOf(/[A-Z]/) || prefix.lastIndexOf('_') || prefix.lastIndexOf('-');
    return lastSpace > 0 ? prefix.substring(0, lastSpace + 1) : prefix;
  }

  proposeOptimizedStructure() {
    const structure = {
      root: 'src',
      tree: {}
    };
    
    // Gruppiere Dateien basierend auf Clustern und Problemen
    const featureClusters = this.stats.clusters.filter(c => 
      c.type === 'feature' || c.files.length > 2
    );
    
    // Feature-Ordner erstellen
    if (featureClusters.length > 0) {
      structure.tree.features = {};
      
      featureClusters.forEach((cluster, index) => {
        const featureName = this.getFeatureName(cluster, index);
        structure.tree.features[featureName] = {};
        
        cluster.files.forEach(filePath => {
          const fileName = path.basename(filePath);
          structure.tree.features[featureName][fileName] = {
            from: filePath
          };
        });
      });
    }
    
    return structure;
  }

  generateFileMappings(proposedStructure) {
    const mappings = [];
    
    // Durch Feature-Struktur iterieren
    if (proposedStructure.tree.features) {
      for (const [featureName, files] of Object.entries(proposedStructure.tree.features)) {
        for (const [fileName, fileInfo] of Object.entries(files)) {
          const currentPath = fileInfo.from;
          const proposedPath = `src/features/${featureName}/${fileName}`;
          
          // Prüfe, ob sich der Pfad tatsächlich ändert
          if (currentPath !== proposedPath) {
            mappings.push({
              current: currentPath,
              proposed: proposedPath,
              reason: `Zugehörigkeit zu Feature '${featureName}'`,
              risk: this.calculateMoveRisk(currentPath),
              confidence: 0.7
            });
          }
        }
      }
    }
    
    return mappings;
  }

  calculateMoveRisk(filePath) {
    // Risikobewertung basierend auf:
    // 1. Wie oft wird die Datei importiert?
    // 2. Enthält sie dynamische Imports?
    // 3. Ist sie ein Entry-Point?
    
    const fileData = this.findFileData(filePath);
    if (!fileData) return 'LOW';
    
    let riskScore = 0;
    
    // Hohes Risiko wenn:
    // - Von vielen Dateien importiert
    if (this.getImportCount(filePath) > 10) riskScore += 2;
    
    // - Entry-Point
    if (this.analyzer.entryPoints.has(filePath)) riskScore += 3;
    
    // - Dynamische Imports (vereinfachte Prüfung)
    const content = fileData.content;
    if (content && (
      content.includes('import(') || 
      content.includes('require(') ||
      content.includes('System.import')
    )) {
      riskScore += 2;
    }
    
    if (riskScore >= 3) return 'HIGH';
    if (riskScore >= 1) return 'MEDIUM';
    return 'LOW';
  }

  findFileData(relativePath) {
    const fullPath = path.resolve(this.cwd, relativePath);
    return this.fileMap.get(fullPath);
  }

  getImportCount(filePath) {
    let count = 0;
    
    for (const [, targetSet] of this.importGraph) {
      if (targetSet.has(path.resolve(this.cwd, filePath))) {
        count++;
      }
    }
    
    return count;
  }

  getFeatureName(cluster, index) {
    // Versuche einen aussagekräftigen Namen zu finden
    const fileNames = cluster.files.map(f => path.basename(f, path.extname(f)));
    
    // Gemeinsames Präfix finden
    const prefix = this.findCommonPrefix(fileNames);
    if (prefix && prefix.length > 2) {
      return prefix.toLowerCase();
    }
    
    // Ansonsten den ersten Dateinamen ohne generische Teile verwenden
    const firstFile = fileNames[0];
    const genericSuffixes = [
      'component', 'service', 'util', 'helper', 'model', 
      'controller', 'api', 'hook', 'context', 'provider'
    ];
    
    for (const suffix of genericSuffixes) {
      if (firstFile.toLowerCase().endsWith(suffix)) {
        return firstFile.toLowerCase().replace(suffix, '').replace(/[_-]$/, '');
      }
    }
    
    return `feature-${index + 1}`;
  }

  calculateCurrentMetrics() {
    return {
      averageImportDepth: this.calculateAverageImportDepth(),
      modularityScore: this.calculateModularityScore(),
      fileDistribution: this.getFileDistribution()
    };
  }

  calculateAverageImportDepth() {
    let totalDepth = 0;
    let count = 0;
    
    for (const [filePath, fileData] of this.fileMap) {
      const relativePath = path.relative(this.cwd, filePath);
      const dirDepth = relativePath.split('/').length - 1;
      
      totalDepth += dirDepth;
      count++;
    }
    
    return count > 0 ? (totalDepth / count).toFixed(2) : 0;
  }

  calculateModularityScore() {
    // Vereinfachte Modularitätsberechnung
    const clusters = this.stats.clusters;
    if (clusters.length === 0) return 0;
    
    let totalCohesion = 0;
    clusters.forEach(cluster => {
      totalCohesion += cluster.cohesion || 0;
    });
    
    return (totalCohesion / clusters.length).toFixed(2);
  }

  getFileDistribution() {
    const distribution = {};
    
    for (const [filePath] of this.fileMap) {
      const relativePath = path.relative(this.cwd, filePath);
      const dir = path.dirname(relativePath);
      const topLevelDir = dir.split('/')[0] || 'root';
      
      distribution[topLevelDir] = (distribution[topLevelDir] || 0) + 1;
    }
    
    return distribution;
  }

  calculateClusterCohesion(cluster, importData) {
    // Kohäsion = interne Imports / alle Imports
    let internalImports = 0;
    let totalImports = 0;
    
    cluster.files.forEach(filePath => {
      const file = importData.files[filePath];
      if (!file) return;
      
      file.imports.forEach(importPath => {
        totalImports++;
        if (cluster.files.includes(importPath)) {
          internalImports++;
        }
      });
    });
    
    return totalImports > 0 ? internalImports / totalImports : 0;
  }

  calculateClusterCoupling(cluster, importData) {
    // Kopplung = externe Imports / alle Imports
    let externalImports = 0;
    let totalImports = 0;
    
    cluster.files.forEach(filePath => {
      const file = importData.files[filePath];
      if (!file) return;
      
      file.imports.forEach(importPath => {
        totalImports++;
        if (!cluster.files.includes(importPath)) {
          externalImports++;
        }
      });
    });
    
    return totalImports > 0 ? externalImports / totalImports : 0;
  }

  determineClusterType(cluster, importData) {
    // Bestimme den Clustertyp basierend auf Dateinamen und Import-Mustern
    const fileNames = cluster.files.map(f => path.basename(f).toLowerCase());
    
    // Check for feature files
    const featureKeywords = ['auth', 'user', 'product', 'cart', 'order', 'payment'];
    for (const keyword of featureKeywords) {
      if (cluster.id.includes(keyword) || 
          fileNames.some(name => name.includes(keyword))) {
        return 'feature';
      }
    }
    
    // Check for utility files
    const utilKeywords = ['util', 'helper', 'util', 'common', 'shared'];
    if (fileNames.some(name => utilKeywords.some(kw => name.includes(kw)))) {
      return 'utility';
    }
    
    // Check for component files
    const componentKeywords = ['component', 'ui', 'view', 'screen', 'page'];
    if (fileNames.some(name => componentKeywords.some(kw => name.includes(kw)))) {
      return 'component';
    }
    
    return 'unknown';
  }

  detectLayerViolations(problems) {
    // Vereinfachte Layer-Erkennung basierend auf Ordnernamen
    const layerPatterns = {
      'domain': /(domain|model|entity|types?)/i,
      'application': /(service|usecase|handler)/i,
      'infrastructure': /(repository|dao|api|client|adapter)/i,
      'ui': /(component|ui|view|screen|page)/i
    };
    
    // Prüfe Imports zwischen Layern
    for (const [source, targetSet] of this.importGraph) {
      const sourceRel = path.relative(this.cwd, source);
      const sourceLayer = this.determineLayer(sourceRel, layerPatterns);
      
      for (const target of targetSet) {
        const targetRel = path.relative(this.cwd, target);
        const targetLayer = this.determineLayer(targetRel, layerPatterns);
        
        // Layer-Violation: Niedrigere Layer sollten nicht von höheren Layern importieren
        const layerOrder = ['domain', 'application', 'infrastructure', 'ui'];
        const sourceIndex = layerOrder.indexOf(sourceLayer);
        const targetIndex = layerOrder.indexOf(targetLayer);
        
        if (sourceIndex > targetIndex && sourceIndex - targetIndex > 1) {
          problems.push({
            type: 'LAYER_VIOLATION',
            severity: 'MEDIUM',
            files: [sourceRel, targetRel],
            description: `${sourceLayer.toUpperCase()} importiert von ${targetLayer.toUpperCase()} (Verletzung der Schichtarchitektur)`,
            suggestedFix: {
              action: 'REORGANIZE',
              details: 'Importrichtung überprüfen oder in passenden Layer verschieben',
              confidence: 0.6
            }
          });
        }
      }
    }
  }

  determineLayer(filePath, layerPatterns) {
    const lowerPath = filePath.toLowerCase();
    
    for (const [layer, pattern] of Object.entries(layerPatterns)) {
      if (pattern.test(lowerPath)) {
        return layer;
      }
    }
    
    // Fallback basierend auf Ordnerstruktur
    const dirs = filePath.split('/');
    if (dirs.some(dir => dir.includes('component'))) return 'ui';
    if (dirs.some(dir => dir.includes('service'))) return 'application';
    if (dirs.some(dir => dir.includes('api'))) return 'infrastructure';
    
    return 'unknown';
  }

  detectUtilitySprawl(problems) {
    // Finde Dateien, die von vielen anderen importiert werden
    const importCounts = new Map();
    
    // Zähle, wie oft jede Datei importiert wird
    for (const [, targetSet] of this.importGraph) {
      for (const target of targetSet) {
        const targetRel = path.relative(this.cwd, target);
        importCounts.set(targetRel, (importCounts.get(targetRel) || 0) + 1);
      }
    }
    
    // Hoher Import-Count + generischer Name = Utility-Sprawl
    const totalFiles = this.fileMap.size;
    
    for (const [filePath, count] of importCounts) {
      const percentage = (count / totalFiles) * 100;
      
      if (percentage > 30) { // Von >30% aller Dateien importiert
        const fileName = path.basename(filePath).toLowerCase();
        const isGeneric = fileName.includes('util') || 
                         fileName.includes('helper') || 
                         fileName.includes('common');
        
        if (isGeneric) {
          problems.push({
            type: 'UTILITY_SPRAWL',
            severity: 'MEDIUM',
            files: [filePath],
            description: `Utility-Datei wird von ${Math.round(percentage)}% aller Dateien importiert`,
            suggestedFix: {
              action: 'MOVE',
              targetPath: 'src/shared/utils/',
              confidence: 0.8
            }
          });
        }
      }
    }
  }

  detectGodFolders(problems) {
    // Finde Ordner mit vielen Dateien aber niedriger Kohäsion
    const folderStats = {};
    
    // Dateien nach Ordner gruppieren
    for (const [filePath] of this.fileMap) {
      const relativePath = path.relative(this.cwd, filePath);
      const dir = path.dirname(relativePath);
      
      if (!folderStats[dir]) {
        folderStats[dir] = {
          fileCount: 0,
          files: []
        };
      }
      
      folderStats[dir].fileCount++;
      folderStats[dir].files.push(relativePath);
    }
    
    // Bewerte jeden Ordner
    for (const [dir, stats] of Object.entries(folderStats)) {
      if (stats.fileCount > 20) { // Viele Dateien
        // Berechne Kohäsion innerhalb des Ordners
        const cohesion = this.calculateFolderCohesion(dir, stats.files);
        
        if (cohesion < 0.3) { // Niedrige Kohäsion
          problems.push({
            type: 'GOD_FOLDER',
            severity: stats.fileCount > 30 ? 'HIGH' : 'MEDIUM',
            files: stats.files.slice(0, 5), // Nur erste 5 zeigen
            description: `Ordner "${dir}" enthält ${stats.fileCount} Dateien mit niedriger Kohäsion (${cohesion.toFixed(2)})`,
            suggestedFix: {
              action: 'SPLIT',
              details: 'In thematische Unterordner aufteilen',
              confidence: 0.7
            }
          });
        }
      }
    }
  }

  calculateFolderCohesion(dir, files) {
    // Einfache Kohäsionsberechnung für Ordner
    let internalImports = 0;
    let totalImports = 0;
    
    files.forEach(filePath => {
      const fileData = this.findFileData(filePath);
      if (!fileData || !fileData.imports) return;
      
      // Gehe durch alle Importe der Datei
      for (const importInfo of fileData.imports.values()) {
        totalImports++;
        const resolved = this.analyzer.resolveImportPath(importInfo.source, 
          path.resolve(this.cwd, filePath));
        
        if (resolved) {
          const importRel = path.relative(this.cwd, resolved);
          const importDir = path.dirname(importRel);
          
          if (importDir === dir) {
            internalImports++;
          }
        }
      }
    });
    
    return totalImports > 0 ? internalImports / totalImports : 0;
  }
}

module.exports = { StructureAnalyzer };