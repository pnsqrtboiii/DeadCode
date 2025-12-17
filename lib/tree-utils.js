// lib/tree-utils.js
const path = require('path');

class TreeUtils {
  /**
   * Erstelle eine Baumstruktur aus einer Liste von Dateipfaden
   * @param {string[]} filePaths - Liste von relativen Dateipfaden
   * @returns {Object} Baumstruktur
   */
  static buildTreeFromPaths(filePaths) {
    const root = {
      name: '',
      type: 'directory',
      children: {},
      fullPath: ''
    };

    for (const filePath of filePaths) {
      const parts = filePath.split('/').filter(part => part.trim() !== '');
      let current = root;

      for (let i = 0; i < parts.length; i++) {
        const part = parts[i];
        const isFile = i === parts.length - 1;
        const isDirectory = !isFile;

        if (!current.children[part]) {
          current.children[part] = {
            name: part,
            type: isFile ? 'file' : 'directory',
            children: isDirectory ? {} : null,
            fullPath: parts.slice(0, i + 1).join('/')
          };
        } else if (isFile && current.children[part].type === 'directory') {
          // Falls bereits als Verzeichnis existiert, aber jetzt als Datei kommt
          current.children[part].type = 'file';
          current.children[part].children = null;
        }

        current = current.children[part];
      }
    }

    // Finde die tatsächliche Wurzel (erster nicht-leerer Teil)
    const firstLevel = Object.keys(root.children);
    if (firstLevel.length === 1 && root.children[firstLevel[0]].type === 'directory') {
      return root.children[firstLevel[0]];
    }

    return root;
  }

  /**
   * Konvertiere eine Baumstruktur in ein ASCII-Format
   * @param {Object} tree - Baumstruktur
   * @param {boolean} showIcons - Ob Icons angezeigt werden sollen
   * @returns {string} ASCII-Darstellung des Baums
   */
  static formatTreeToAscii(tree, showIcons = true) {
    if (!tree || !tree.children) {
      return '';
    }

    const lines = [];
    const prefix = '';
    
    // Hauptverzeichnis
    const icon = showIcons ? '📁 ' : '';
    lines.push(`${icon}${tree.name || '.'}/`);
    
    // Kinder rekursiv verarbeiten
    const children = Object.values(tree.children);
    this._addChildrenToAscii(children, lines, '', '', showIcons);
    
    return lines.join('\n');
  }

  /**
   * Hilfsfunktion um Kinder zum ASCII-Baum hinzuzufügen
   * @param {Array} children - Kinder-Array
   * @param {Array} lines - Array für die Ausgabezeilen
   * @param {string} prefix - Präfix für die aktuelle Ebene
   * @param {string} connector - Verbindungszeichen
   * @param {boolean} showIcons - Ob Icons angezeigt werden sollen
   */
  static _addChildrenToAscii(children, lines, prefix, connector, showIcons) {
    const sortedChildren = children.sort((a, b) => {
      // Verzeichnisse zuerst, dann Dateien, dann alphabetisch
      if (a.type === 'directory' && b.type !== 'directory') return -1;
      if (a.type !== 'directory' && b.type === 'directory') return 1;
      return a.name.localeCompare(b.name);
    });

    sortedChildren.forEach((child, index) => {
      const isLast = index === sortedChildren.length - 1;
      const currentConnector = isLast ? '└─ ' : '├─ ';
      const nextPrefix = isLast ? '   ' : '│  ';
      
      const icon = showIcons ? this._getIconForType(child.type, child.name) : '';
      const suffix = child.type === 'directory' ? '/' : '';
      
      lines.push(`${prefix}${connector}${currentConnector}${icon}${child.name}${suffix}`);
      
      if (child.type === 'directory' && child.children && Object.keys(child.children).length > 0) {
        const childChildren = Object.values(child.children);
        const newPrefix = prefix + (isLast ? '   ' : '│  ');
        const newConnector = '';
        
        // Rekursion für Unterverzeichnisse
        this._addChildrenToAscii(childChildren, lines, newPrefix, newConnector, showIcons);
      }
    });
  }

  /**
   * Erstelle eine kompakte Baumdarstellung (nur Verzeichnisse)
   * @param {Object} tree - Baumstruktur
   * @returns {string} Kompakte Baumdarstellung
   */
  static formatTreeToCompact(tree) {
    const lines = [];
    
    const traverse = (node, prefix, isLast) => {
      if (node.type === 'directory') {
        const connector = prefix === '' ? '' : (isLast ? '└─ ' : '├─ ');
        lines.push(`${prefix}${connector}${node.name}/`);
        
        if (node.children) {
          const children = Object.values(node.children);
          const sortedChildren = children
            .filter(child => child.type === 'directory')
            .sort((a, b) => a.name.localeCompare(b.name));
          
          sortedChildren.forEach((child, index) => {
            const childIsLast = index === sortedChildren.length - 1;
            const childPrefix = prefix + (isLast ? '   ' : '│  ');
            traverse(child, childPrefix, childIsLast);
          });
        }
      }
    };
    
    traverse(tree, '', true);
    return lines.join('\n');
  }

  /**
   * Erstelle einen Vergleich zwischen zwei Bäumen
   * @param {Object} oldTree - Alter Baum
   * @param {Object} newTree - Neuer Baum
   * @returns {string} Vergleichsdarstellung
   */
  static formatTreeComparison(oldTree, newTree) {
    const oldLines = this.formatTreeToAscii(oldTree, false).split('\n');
    const newLines = this.formatTreeToAscii(newTree, false).split('\n');
    
    // Finde maximale Länge für Ausrichtung
    const maxOldLength = Math.max(...oldLines.map(line => line.length));
    const padding = ' '.repeat(4);
    
    const result = [];
    
    // Überschrift
    result.push('CURRENT STRUCTURE'.padEnd(maxOldLength) + padding + 'PROPOSED STRUCTURE');
    result.push('─'.repeat(maxOldLength) + padding + '─'.repeat(50));
    
    // Zeilen paarweise anzeigen
    const maxLines = Math.max(oldLines.length, newLines.length);
    
    for (let i = 0; i < maxLines; i++) {
      const oldLine = oldLines[i] || '';
      const newLine = newLines[i] || '';
      
      // Hervorhebung von Änderungen
      let formattedOldLine = oldLine;
      let formattedNewLine = newLine;
      
      // Prüfe ob sich der Pfad geändert hat
      if (oldLine && newLine && oldLine !== newLine) {
        const oldName = this._extractNameFromLine(oldLine);
        const newName = this._extractNameFromLine(newLine);
        
        if (oldName !== newName) {
          formattedOldLine = `❌ ${oldLine}`;
          formattedNewLine = `✅ ${newLine}`;
        }
      }
      
      result.push(
        formattedOldLine.padEnd(maxOldLength) + 
        padding + 
        formattedNewLine
      );
    }
    
    return result.join('\n');
  }

  /**
   * Erstelle eine detaillierte Baumansicht mit Dateitypen
   * @param {Object} tree - Baumstruktur
   * @returns {string} Detaillierte Baumdarstellung
   */
  static formatTreeToDetailed(tree) {
    const lines = [];
    
    const traverse = (node, prefix, isLast, depth = 0) => {
      const connector = prefix === '' ? '' : (isLast ? '└─ ' : '├─ ');
      const icon = this._getIconForType(node.type, node.name);
      const suffix = node.type === 'directory' ? '/' : '';
      
      let line = `${prefix}${connector}${icon}${node.name}${suffix}`;
      
      // Dateiinformationen hinzufügen (Größe, Typ, etc.)
      if (node.type === 'file') {
        const ext = path.extname(node.name).toLowerCase();
        const fileType = this._getFileTypeDescription(ext);
        line += ` ${this._colorize(`(${fileType})`, 'gray')}`;
      }
      
      lines.push(line);
      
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
          traverse(child, childPrefix, childIsLast, depth + 1);
        });
      }
    };
    
    traverse(tree, '', true);
    return lines.join('\n');
  }

  /**
   * Extrahiere den Namen aus einer Baumzeile
   * @param {string} line - Baumzeile
   * @returns {string} Datei-/Verzeichnisname
   */
  static _extractNameFromLine(line) {
    // Entferne Icons und Präfixe
    const cleaned = line
      .replace(/[📁📄📝⚙️🔧🔨🎨🐛🚀✨✅❌⚠️🔴🟡🟢🔵🟣🟠⚫️⚪️🟤]/g, '')
      .replace(/^[│├└─\s]+/, '')
      .replace(/\/$/, '');
    
    return cleaned.trim();
  }

  /**
   * Bestimme Icon basierend auf Dateityp und Name
   * @param {string} type - 'file' oder 'directory'
   * @param {string} name - Dateiname
   * @returns {string} Emoji-Icon
   */
  static _getIconForType(type, name) {
    if (type === 'directory') {
      // Spezielle Verzeichnis-Icons
      if (name.includes('component')) return '🧩 ';
      if (name.includes('service')) return '⚙️ ';
      if (name.includes('util') || name.includes('helper')) return '🔧 ';
      if (name.includes('hook')) return '🎣 ';
      if (name.includes('context')) return '🏛️ ';
      if (name.includes('type') || name.includes('interface')) return '📋 ';
      if (name.includes('test') || name.includes('spec')) return '🧪 ';
      if (name.includes('mock')) return '🎭 ';
      if (name.includes('style') || name.includes('css')) return '🎨 ';
      if (name.includes('asset') || name.includes('image')) return '🖼️ ';
      if (name.includes('feature')) return '✨ ';
      return '📁 ';
    }
    
    // Datei-Icons basierend auf Erweiterung
    const ext = path.extname(name).toLowerCase();
    switch (ext) {
      case '.js':
      case '.jsx':
      case '.ts':
      case '.tsx':
        return '📄 ';
      case '.json':
        return '📝 ';
      case '.css':
      case '.scss':
      case '.less':
        return '🎨 ';
      case '.html':
        return '🌐 ';
      case '.md':
        return '📘 ';
      case '.png':
      case '.jpg':
      case '.jpeg':
      case '.gif':
      case '.svg':
        return '🖼️ ';
      case '.test.js':
      case '.spec.js':
      case '.test.ts':
      case '.spec.ts':
        return '🧪 ';
      default:
        return '📄 ';
    }
  }

  /**
   * Beschreibung für Dateityp
   * @param {string} extension - Dateiendung
   * @returns {string} Beschreibung
   */
  static _getFileTypeDescription(extension) {
    const types = {
      '.js': 'JavaScript',
      '.jsx': 'JSX',
      '.ts': 'TypeScript',
      '.tsx': 'TSX',
      '.json': 'JSON',
      '.css': 'CSS',
      '.scss': 'SCSS',
      '.less': 'Less',
      '.html': 'HTML',
      '.md': 'Markdown',
      '.png': 'Image',
      '.jpg': 'Image',
      '.jpeg': 'Image',
      '.gif': 'GIF',
      '.svg': 'SVG',
      '.test.js': 'Test',
      '.spec.js': 'Test'
    };
    
    return types[extension] || 'File';
  }

  /**
   * Farbe für Konsolenausgabe (vereinfacht)
   * @param {string} text - Text
   * @param {string} color - Farbe
   * @returns {string} Farbiger Text
   */
  static _colorize(text, color) {
    const colors = {
      gray: '\x1b[90m',
      green: '\x1b[32m',
      yellow: '\x1b[33m',
      blue: '\x1b[34m',
      red: '\x1b[31m',
      reset: '\x1b[0m'
    };
    
    return `${colors[color] || ''}${text}${colors.reset}`;
  }

  /**
   * Erstelle einen Baum aus der aktuellen Dateistruktur
   * @param {string} cwd - Aktuelles Arbeitsverzeichnis
   * @param {Array} filePaths - Liste von Dateipfaden
   * @returns {Object} Baumstruktur
   */
  static createTreeFromCurrentStructure(cwd, filePaths) {
    const relativePaths = filePaths.map(fullPath => 
      path.relative(cwd, fullPath).replace(/\\/g, '/')
    );
    
    return this.buildTreeFromPaths(relativePaths);
  }

  /**
   * Erstelle einen Baum aus den vorgeschlagenen Änderungen
   * @param {string} cwd - Aktuelles Arbeitsverzeichnis
   * @param {Array} currentPaths - Aktuelle Dateipfade
   * @param {Array} mappings - Mapping von alt zu neu
   * @returns {Object} Baumstruktur
   */
  static createTreeFromProposedStructure(cwd, currentPaths, mappings) {
    const mappingMap = {};
    mappings.forEach(mapping => {
      mappingMap[mapping.current] = mapping.proposed;
    });
    
    const proposedPaths = currentPaths.map(p => {
      const relativePath = path.relative(cwd, p).replace(/\\/g, '/');
      return mappingMap[relativePath] || relativePath;
    });
    
    return this.buildTreeFromPaths(proposedPaths);
  }

  /**
   * Erstelle eine Hierarchie-Ansicht für die Berichterstattung
   * @param {Object} tree - Baumstruktur
   * @param {Object} options - Optionen für die Formatierung
   * @returns {string} Formatierte Hierarchie
   */
  static formatHierarchy(tree, options = {}) {
    const {
      showFiles = true,
      showIcons = true,
      maxDepth = 5,
      highlightChanges = false,
      changedPaths = new Set()
    } = options;
    
    const lines = [];
    
    const traverse = (node, prefix, isLast, depth = 0) => {
      if (depth > maxDepth) return;
      
      const connector = prefix === '' ? '' : (isLast ? '└─ ' : '├─ ');
      const icon = showIcons ? this._getIconForType(node.type, node.name) : '';
      const suffix = node.type === 'directory' ? '/' : '';
      
      // Prüfe ob dieser Pfad geändert wird
      const isChanged = highlightChanges && changedPaths.has(node.fullPath);
      const changeIndicator = isChanged ? '🔄 ' : '';
      
      lines.push(`${prefix}${connector}${changeIndicator}${icon}${node.name}${suffix}`);
      
      if (node.type === 'directory' && node.children) {
        const children = Object.values(node.children);
        
        // Filtere Dateien wenn showFiles false ist
        const filteredChildren = showFiles 
          ? children 
          : children.filter(child => child.type === 'directory');
        
        const sortedChildren = filteredChildren.sort((a, b) => {
          if (a.type === 'directory' && b.type !== 'directory') return -1;
          if (a.type !== 'directory' && b.type === 'directory') return 1;
          return a.name.localeCompare(b.name);
        });
        
        sortedChildren.forEach((child, index) => {
          const childIsLast = index === sortedChildren.length - 1;
          const childPrefix = prefix + (isLast ? '   ' : '│  ');
          traverse(child, childPrefix, childIsLast, depth + 1);
        });
        
        // Füge eine Leerzeile zwischen Hauptverzeichnissen hinzu
        if (depth === 0 && !isLast) {
          lines.push(prefix + '│');
        }
      }
    };
    
    traverse(tree, '', true);
    return lines.join('\n');
  }
}

module.exports = TreeUtils;