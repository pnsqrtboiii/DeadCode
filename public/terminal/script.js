// public/terminal/script.js
class TerminalUI {
  constructor() {
    this.apiBase = window.location.origin;
    this.sessionId = `session-${Date.now()}-${Math.random()
      .toString(36)
      .substr(2, 9)}`;
    this.commandHistory = [];
    this.historyIndex = -1;
    this.currentTask = null;
    this.autoCompleteCache = [];

    this.initialize();
  }

  async initialize() {
    console.log("🚀 Terminal UI Initializing...");

    // DOM-Elemente mit Fallbacks
    this.elements = {
        // Terminal
        terminalInput: document.getElementById("terminalInput"),
        terminalOutput: document.getElementById("terminalOutput"),
        suggestions: document.getElementById("suggestions"),
        
        // Project Stats
        fileCount: this.safeGetElement("fileCount"),
        projectSize: this.safeGetElement("projectSize"),
        healthScore: this.safeGetElement("healthScore"),
        projectPath: this.safeGetElement("projectPath"),
        currentPath: this.safeGetElement("currentPath") || this.safeGetElement("projectPath"),
        
        // Server Info
        serverPort: this.safeGetElement("serverPort"),
        memoryUsage: this.safeGetElement("memoryUsage"),
        uptime: this.safeGetElement("uptime"),
        serverStatus: this.safeGetElement("serverStatus"),
        status: this.safeGetElement("status"),
        
        // Modals
        btnShutdown: this.safeGetElement("btnShutdown"),
        shutdownModal: this.safeGetElement("shutdownModal"),
        progressModal: this.safeGetElement("progressModal"),
        btnCancelShutdown: this.safeGetElement("btnCancelShutdown"),
        btnConfirmShutdown: this.safeGetElement("btnConfirmShutdown"),
        btnCancelProgress: this.safeGetElement("btnCancelProgress"),
        progressTitle: this.safeGetElement("progressTitle"),
        progressFill: this.safeGetElement("progressFill"),
        progressText: this.safeGetElement("progressText"),
        progressLogs: this.safeGetElement("progressLogs"),
        
        // Stats
        statUnusedFiles: this.safeGetElement("statUnusedFiles"),
        statDeadExports: this.safeGetElement("statDeadExports"),
        statDeadImports: this.safeGetElement("statDeadImports"),
        statUnusedCode: this.safeGetElement("statUnusedCode"),
        
        // Lists
        recentList: this.safeGetElement("recentList"),
        
        // Tabs
        tabs: document.querySelectorAll(".tab"),
        tabContents: document.querySelectorAll(".tab-content"),
        
        // File Browser
        currentDir: this.safeGetElement("currentDir"),
        btnGoUp: this.safeGetElement("btnGoUp"),
        btnRefreshFiles: this.safeGetElement("btnRefreshFiles"),
        btnTogglePreview: this.safeGetElement("btnTogglePreview"),
        btnClosePreview: this.safeGetElement("btnClosePreview"),
        fileCountBadge: this.safeGetElement("fileCountBadge"),
        
        // Buttons
        btnRefresh: this.safeGetElement("btnRefresh"),
        btnQuickAnalyze: this.safeGetElement("btnQuickAnalyze"),
        btnSendCommand: this.safeGetElement("btnSendCommand"),
        btnExport: this.safeGetElement("btnExport"),
        btnTreeView: this.safeGetElement("btnTreeView"),
        btnRunAnalysis: this.safeGetElement("btnRunAnalysis"),
        btnAnalyzeStructure: this.safeGetElement("btnAnalyzeStructure"),
        btnViewProposed: this.safeGetElement("btnViewProposed"),
        
        // Footer
        serverPortFooter: this.safeGetElement("serverPortFooter")
    };

    // Debug: Zeige fehlende Elemente
    this.logMissingElements();

    // Event Listeners
    this.setupEventListeners();

    // Starte Matrix Rain
    this.startMatrixRain();

    // Lade Projektinformationen
    await this.loadProjectInfo();

    // Starte Periodische Updates
    this.startPeriodicUpdates();

    // Focus auf Terminal Input (nur wenn Terminal-Tab aktiv)
    this.elements.terminalInput?.focus();

    console.log("✅ Terminal UI Ready");

    // Begrüßungsnachricht
    this.printWelcomeMessage();

    // Starte mit Dashboard Tab
    this.switchTab('analysis');
    if (!localStorage.getItem(filePreviewVisible))
    localStorage.setItem('filePreviewVisible', 'true');
}

// Neue Hilfsmethode hinzufügen
safeGetElement(id) {
    const element = document.getElementById(id);
    if (!element) {
        console.warn(`⚠️ Element mit ID '${id}' nicht gefunden`);
    }
    return element;
}

  logMissingElements() {
    console.log("🔍 Checking for missing elements:");
    Object.entries(this.elements).forEach(([key, element]) => {
        if (!element && key !== 'terminalInput') { // terminalInput kann null sein im Dashboard
            console.warn(`❌ Missing: ${key}`);
        } else if (element) {
            console.log(`✅ Found: ${key}`);
        }
    });
}

  setupEventListeners() {
    // Terminal Input (nur wenn Element existiert)
    this.elements.terminalInput?.addEventListener("keydown", (e) =>
        this.handleTerminalInput(e)
    );
    this.elements.terminalInput?.addEventListener("input", (e) =>
        this.handleInputChange(e)
    );

    // Quick Action Buttons
    document.querySelectorAll(".btn-action").forEach((btn) => {
        btn.addEventListener("click", (e) => {
            const command =
                e.target.dataset.command ||
                e.target.closest(".btn-action").dataset.command;
            this.executeCommand(command);
        });
    });

    // Tab Navigation
    this.elements.tabs?.forEach((tab) => {
        tab.addEventListener("click", (e) => {
            const tabName =
                e.target.dataset.tab || e.target.closest(".tab").dataset.tab;
            this.switchTab(tabName);
        });
    });

    // Shutdown Modal (mit optional chaining)
    this.elements.btnShutdown?.addEventListener("click", () => {
        this.elements.shutdownModal?.classList.add("active");
    });

    this.elements.btnCancelShutdown?.addEventListener("click", () => {
        this.elements.shutdownModal?.classList.remove("active");
    });

    this.elements.btnConfirmShutdown?.addEventListener("click", () => {
        this.shutdownServer();
    });

    // Progress Modal
    this.elements.btnCancelProgress?.addEventListener("click", () => {
        this.cancelCurrentTask();
    });

    // Close modals on ESC
    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
            this.elements.shutdownModal?.classList.remove("active");
            this.elements.progressModal?.classList.remove("active");
        }
    });

    // Click outside modal to close
    this.elements.shutdownModal?.addEventListener("click", (e) => {
        if (e.target === this.elements.shutdownModal) {
            this.elements.shutdownModal?.classList.remove("active");
        }
    });

    this.elements.progressModal?.addEventListener("click", (e) => {
        if (e.target === this.elements.progressModal) {
            this.elements.progressModal?.classList.remove("active");
        }
    });

    // File Browser Buttons
    document.getElementById("btnGoUp")?.addEventListener("click", () => {
        this.navigateUp();
    });

    document.getElementById("btnRefreshFiles")?.addEventListener("click", () => {
        const currentDir =
            document.getElementById("currentDir")?.textContent || ".";
        this.listDirectory(currentDir);
    });

    document.getElementById("btnTreeView")?.addEventListener("click", () => {
        this.showTree("current");
        this.switchTab("structure");
    });

    // Analysis Tab Button
    document.getElementById("btnRunAnalysis")?.addEventListener("click", () => {
        this.startAnalysis();
    });

    // Structure Tab Buttons
    document.getElementById("btnAnalyzeStructure")?.addEventListener("click", () => {
        this.analyzeStructure();
    });

    document.getElementById("btnViewProposed")?.addEventListener("click", () => {
        this.showTree("proposed");
    });

    // Neue Event Listener für das verbesserte Design
    document.getElementById('btnQuickAnalyze')?.addEventListener('click', () => {
        this.startAnalysis();
        this.switchTab('analysis');
    });

    document.getElementById('btnRefresh')?.addEventListener('click', () => {
        this.loadProjectInfo();
        this.listDirectory('.');
    });

    document.getElementById('btnSendCommand')?.addEventListener('click', () => {
        this.processCommand();
    });

    document.getElementById('btnExport')?.addEventListener('click', () => {
        this.exportReport();
    });

    // Neue Event Listener für File Preview
    document.getElementById('btnTogglePreview')?.addEventListener('click', () => {
        this.toggleFilePreview();
    });
    
    document.getElementById('btnClosePreview')?.addEventListener('click', () => {
        this.closeFilePreview();
    });
}

  async navigateUp() {
    const currentDir =
      document.getElementById("currentDir")?.textContent || "/";

    if (currentDir === "/" || currentDir === ".") {
      this.printLine("Already at root directory");
      return;
    }

    // Einen Level nach oben gehen
    const parts = currentDir.split("/").filter((p) => p);
    parts.pop(); // Letzten Teil entfernen

    const newPath = parts.length === 0 ? "/" : parts.join("/");
    await this.listDirectory(newPath);
  }  

  // Neue Methode: Datei-Vorschau umschalten
toggleFilePreview() {
    const previewContainer = document.getElementById('filePreviewContainer');
    previewContainer.classList.toggle('active');
    
    // Speichere Einstellung im localStorage
    const isVisible = previewContainer.classList.contains('active');
    localStorage.setItem('filePreviewVisible', isVisible.toString());
    
    // Update Button Icon
    const btnToggle = document.getElementById('btnTogglePreview');
    if (btnToggle) {
        btnToggle.innerHTML = isVisible 
            ? '<i class="fas fa-eye-slash"></i>'
            : '<i class="fas fa-eye"></i>';
        btnToggle.title = isVisible ? 'Hide preview' : 'Show preview';
    }
}

// Neue Methode: Datei-Vorschau schließen
closeFilePreview() {
    const previewContainer = document.getElementById('filePreviewContainer');
    previewContainer.classList.remove('active');
    
    // Entferne Auswahl aus Dateiliste
    const selectedFile = document.querySelector('.file-item.selected');
    if (selectedFile) {
        selectedFile.classList.remove('selected');
    }
    
    // Zurück zu Platzhalter
    document.getElementById('filePreviewContent').innerHTML = `
        <div class="preview-placeholder">
            <i class="fas fa-file-alt fa-2x"></i>
            <p>Select a file to preview</p>
        </div>
    `;
    
    localStorage.setItem('filePreviewVisible', 'false');
}

  handleTerminalInput(e) {
    switch (e.key) {
      case "Enter":
        e.preventDefault();
        this.processCommand();
        break;

      case "Tab":
        e.preventDefault();
        this.handleTabComplete();
        break;

      case "ArrowUp":
        e.preventDefault();
        this.navigateHistory(-1);
        break;

      case "ArrowDown":
        e.preventDefault();
        this.navigateHistory(1);
        break;

      case "c":
        if (e.ctrlKey) {
          e.preventDefault();
          this.printLine("^C");
          this.currentTask = null;
        }
        break;

      case "l":
        if (e.ctrlKey) {
          e.preventDefault();
          this.clearTerminal();
        }
        break;
    }
  }

  handleInputChange(e) {
    const input = e.target.value.trim();
    if (input.length > 0) {
      this.updateSuggestions(input);
    } else {
      this.clearSuggestions();
    }
  }

  async processCommand() {
    const input = this.elements.terminalInput.value.trim();
    if (!input) return;

    // Zeige Befehl im Terminal
    this.printCommand(input);

    // Zur History hinzufügen
    this.commandHistory.push(input);
    this.historyIndex = this.commandHistory.length;

    // Input leeren
    this.elements.terminalInput.value = "";
    this.clearSuggestions();

    // Befehl verarbeiten
    await this.executeCommand(input);
  }

  async executeCommand(input) {
    const [command, ...args] = input.split(" ");

    try {
      switch (command.toLowerCase()) {
        case "help":
          await this.showHelp();
          break;

        case "analyze":
          await this.startAnalysis();
          break;

        case "clean":
        case "apply":
          await this.cleanCode(args.includes("--dry-run"));
          break;

        case "dry-run":
          await this.cleanCode(true);
          break;

        case "structure":
          await this.analyzeStructure();
          break;

        case "tree":
          await this.showTree(args[0] || "current");
          break;

        case "stats":
          await this.showStats();
          break;

        case "ls":
          await this.listDirectory(args[0] || ".");
          break;

        case "cat":
          if (args[0]) {
            await this.showFile(args[0]);
          } else {
            this.printError("Usage: cat <file>");
          }
          break;

        case "config":
          await this.showConfig();
          break;

        case "clear":
          this.clearTerminal();
          break;

        case "exit":
        case "quit":
          this.shutdownServer();
          break;

        default:
          // API-Befehl versuchen
          await this.sendTerminalCommand(input);
          break;
      }

      // Zu Recent Actions hinzufügen
      this.addRecentAction(input);
    } catch (error) {
      this.printError(`Command failed: ${error.message}`);
      console.error("Command error:", error);
    }
  }

  async sendTerminalCommand(command) {
    try {
      const response = await fetch(`${this.apiBase}/api/terminal/command`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ command, args: [] }),
      });

      const data = await response.json();

      if (data.success) {
        this.printOutput(data.output);
      } else {
        this.printError(data.output);
      }
    } catch (error) {
      this.printError(`API error: ${error.message}`);
    }
  }

  async startAnalysis() {
    try {
      this.showProgress("🔍 Analyzing project...");

      const response = await fetch(`${this.apiBase}/api/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });

      const data = await response.json();

      if (data.sessionId) {
        this.monitorTask(data.sessionId, "analysis");
      } else {
        throw new Error("No session ID received");
      }
    } catch (error) {
      this.hideProgress();
      this.printError(`Analysis failed: ${error.message}`);
    }
  }

  async analyzeStructure() {
    try {
      this.showProgress("🏗️  Analyzing repository structure...");

      const response = await fetch(`${this.apiBase}/api/structure`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });

      const data = await response.json();

      if (data.sessionId) {
        this.monitorTask(data.sessionId, "structure");
      } else {
        throw new Error("No session ID received");
      }
    } catch (error) {
      this.hideProgress();
      this.printError(`Structure analysis failed: ${error.message}`);
    }
  }

  async cleanCode(dryRun = false) {
    try {
      const action = dryRun ? "dry-run" : "clean";
      const message = dryRun
        ? "🧪 Running dry run..."
        : "🧹 Cleaning dead code...";

      this.showProgress(message);

      const endpoint = dryRun ? "/api/clean/dry-run" : "/api/clean/apply";
      const response = await fetch(`${this.apiBase}${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });

      const data = await response.json();

      if (data.sessionId) {
        this.monitorTask(data.sessionId, action);
      } else {
        throw new Error("No session ID received");
      }
    } catch (error) {
      this.hideProgress();
      this.printError(`Cleanup failed: ${error.message}`);
    }
  }

  async monitorTask(sessionId, type) {
    console.log(`📡 Monitoring task: ${sessionId} (${type})`);
    this.currentTask = { id: sessionId, type };

    // EventSource URL loggen
    const streamUrl = `${this.apiBase}/api/stream/${sessionId}`;
    console.log(`📡 Connecting to EventSource: ${streamUrl}`);

    // EventSource für Live-Updates
    const eventSource = new EventSource(streamUrl);

    eventSource.onopen = () => {
        console.log(`✅ EventSource connected for session ${sessionId}`);
    };

    eventSource.onmessage = (event) => {
        //console.log(`📡 Event received:`, event.data);
        
        try {
            const data = JSON.parse(event.data);
            console.log(`📡 Event type: ${data.type}`);

            switch (data.type) {
                case "log":
                    console.log(`📝 Log: ${data.data}`);
                    this.appendProgressLog(data.data);
                    break;

                case "progress":
                    console.log(`📊 Progress: ${JSON.stringify(data.data)}`);
                    this.updateProgress(data.data);
                    break;

                case "complete":
                    console.log(`✅ Task complete:`, data.data);
                    this.taskComplete(data.data);
                    eventSource.close();
                    break;

                case "error":
                    console.error(`❌ Task error:`, data.data);
                    this.taskError(data.data);
                    eventSource.close();
                    break;
            }
        } catch (error) {
            console.error('❌ Error parsing EventSource message:', error);
        }
    };

    eventSource.onerror = (error) => {
        console.error('❌ EventSource error:', error);
        console.log('EventSource readyState:', eventSource.readyState);
        eventSource.close();
        this.hideProgress();
        this.printError('Task monitoring failed - connection lost');
    };

    // Setze einen Timeout, falls die Verbindung nicht aufgebaut wird
    setTimeout(() => {
        if (eventSource.readyState === EventSource.CONNECTING) {
            console.warn('⚠️ EventSource still connecting after 5 seconds');
            this.printError('Connection timeout - check server logs');
        }
    }, 5000);
}
  updateProgress(data) {
    const { status, progress, logs } = data;

    // Update Progress Bar
    this.elements.progressFill.style.width = `${progress}%`;
    this.elements.progressText.textContent = `${Math.round(progress)}%`;

    // Update Logs
    if (logs && logs.length > 0) {
      logs.forEach((log) => this.appendProgressLog(log));
    }

    // Update Title basierend auf Status
    const statusTitles = {
      starting: "Starting...",
      loading_report: "Loading report...",
      analyzing: "Analyzing...",
      simulating_cleanup: "Simulating cleanup...",
      creating_backup: "Creating backup...",
      analyzing_structure: "Analyzing structure...",
    };

    if (statusTitles[status]) {
      this.elements.progressTitle.textContent = statusTitles[status];
    }
  }

  appendProgressLog(log) {
    const logElement = document.createElement("div");
    logElement.className = "progress-log";
    logElement.textContent = log;

    this.elements.progressLogs.appendChild(logElement);

    // Auto-Scroll
    this.elements.progressLogs.scrollTop =
      this.elements.progressLogs.scrollHeight;
  }

  taskComplete(data) {
  const { status, result, error } = data;

  this.hideProgress();

  if (status === "completed" && result) {
    // Ergebnisse anzeigen
    this.displayTaskResults(this.currentTask.type, result);

    // Stats aktualisieren
    this.updateStatsFromResult(result);

    this.printSuccess(`${this.currentTask.type} completed successfully!`);
    
    // SPEICHERE DEN REPORT IM SPEICHER
    if (this.currentTask.type === 'analysis' && result.report) {
      this.latestAnalysisReport = result.report;
      console.log('📊 Analysis report saved in memory');
      
      // Wenn der Analysis Tab gerade aktiv ist, aktualisiere ihn
      const activeTab = document.querySelector('.tab.active');
      if (activeTab && activeTab.dataset.tab === 'analysis') {
        this.displayAnalysisResults(this.latestAnalysisReport);
      }
    }
  } else if (error) {
    this.printError(`Task failed: ${error}`);
  }

  this.currentTask = null;
}

  taskError(error) {
    this.hideProgress();
    this.printError(`Task error: ${error}`);
    this.currentTask = null;
  }

  displayTaskResults(type, result) {
    switch (type) {
      case "analysis":
        this.displayAnalysisResults(result);
        break;

      case "structure":
        this.displayStructureResults(result);
        break;

      case "clean_dryrun":
      case "clean_apply":
        this.displayCleanupResults(result);
        break;
    }
  }

  displayAnalysisResults(result) {
    const report = result.report;

    // Zu Terminal hinzufügen
    this.printLine("\n📊 ANALYSIS RESULTS:");
    this.printLine(`  Files analyzed: ${report.metadata?.analyzedFiles || 0}`);
    this.printLine(`  Unused files: ${report.unusedFiles?.length || 0}`);
    this.printLine(`  Unused exports: ${report.unusedExports?.length || 0}`);
    this.printLine(`  Unused imports: ${report.unusedImports?.length || 0}`);

    // Stats aktualisieren
    this.updateStats({
      unusedFiles: report.unusedFiles?.length || 0,
      deadExports: report.unusedExports?.length || 0,
      deadImports: report.unusedImports?.length || 0,
    });

    // Health Score berechnen
    this.updateHealthScore(report);
  }

  displayStructureResults(result) {
    const { currentTree, proposedTree, problems } = result;

    // Struktur anzeigen
    this.printLine("\n🏗️  STRUCTURE ANALYSIS:");

    if (currentTree) {
      this.printLine("\nCurrent structure:");
      this.printLine(currentTree);
    }

    if (proposedTree) {
      this.printLine("\nProposed structure:");
      this.printLine(proposedTree);
    }

    if (problems && problems.length > 0) {
      this.printLine(`\n⚠️  Found ${problems.length} structural problems`);
    }

    // Struktur-Tab aktualisieren
    this.updateStructureTab(result);
  }

  displayCleanupResults(result) {
    const dryRun = result.dryRun;
    const action = dryRun ? "Would remove" : "Removed";

    this.printLine(`\n${dryRun ? "🧪 DRY RUN" : "🧹 CLEANUP"}:`);
    this.printLine(`  ${action} ${result.fileRemovals || 0} files`);
    this.printLine(`  ${action} ${result.itemsRemoved?.total || 0} items`);

    if (result.totalSizeReduction) {
      this.printLine(
        `  Size reduction: ${this.formatBytes(result.totalSizeReduction)}`
      );
    }

    if (result.backupPath) {
      this.printLine(`  Backup created: ${result.backupPath}`);
    }
  }

  async loadProjectInfo() {
    try {
        // Versuche zuerst den Status-Endpoint
        const statusResponse = await fetch(`${this.apiBase}/api/status`);
        if (!statusResponse.ok) {
            throw new Error(`Server status: ${statusResponse.status}`);
        }
        
        const statusData = await statusResponse.json();
        
        // Dann Projektinfo laden
        const response = await fetch(`${this.apiBase}/api/project`);
        const data = await response.json();

        // Projektinformationen anzeigen
        this.elements.fileCount.textContent = data.files || 0;
        this.elements.projectSize.textContent = this.formatBytes(data.size || 0);
        
        // Aktualisiere verschiedene Pfad-Anzeigen
        const projectPath = data.path || "Unknown";
        if (this.elements.projectPath) {
            this.elements.projectPath.textContent = projectPath;
        }
        if (this.elements.currentPath) {
            this.elements.currentPath.textContent = projectPath;
        }
        
        // Struktur-Info in Terminal ausgeben
        if (data.structure) {
            this.printLine(`📁 Project loaded: ${data.path}`);
            this.printLine(`  Files: ${data.files}, Size: ${this.formatBytes(data.size)}`);
            this.printLine(`  Structure: ${data.structure.directories} dirs, ${data.structure.files} files`);
        }
        
        // Server-Port aktualisieren
        if (statusData.port && this.elements.serverPort) {
            this.elements.serverPort.textContent = statusData.port;
        }
        if (statusData.port && this.elements.serverPortFooter) {
            this.elements.serverPortFooter.textContent = statusData.port;
        }
        
        // Status aktualisieren
        if (this.elements.status) {
            this.elements.status.textContent = statusData.status === 'online' ? '● ONLINE' : '○ OFFLINE';
            this.elements.status.style.color = statusData.status === 'online' ? '#00ff00' : '#ff0000';
        }
        
    } catch (error) {
        console.error('Failed to load project info:', error);
        this.printError('Failed to load project information. Server may be starting...');
        
        // Fallback-Werte setzen
        this.elements.fileCount.textContent = '0';
        this.elements.projectSize.textContent = '0 KB';
        this.elements.projectPath.textContent = '/current/project';
        
        if (this.elements.status) {
            this.elements.status.textContent = '○ CONNECTING';
            this.elements.status.style.color = '#ffff00';
        }
    }
}

  async showHelp() {
    const helpText = `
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
  backup            - Create backup
  restore <id>      - Restore from backup
  help              - Show this help
  clear             - Clear terminal
  exit / quit       - Shutdown server

💡 TIPS:
  - Use Tab for autocomplete
  - Use ↑/↓ for command history
  - Add --help to any command for details
        `.trim();

    this.printOutput(helpText);
  }

  async showTree(type = "current") {
    try {
      const endpoint =
        type === "proposed" ? "/api/tree/proposed" : "/api/tree/current";
      const response = await fetch(`${this.apiBase}${endpoint}`);
      const data = await response.json();

      if (data.ascii) {
        this.printLine(`${type.toUpperCase()} TREE STRUCTURE:`);
        this.printLine(data.ascii);

        // In Structure Tab anzeigen
        if (type === "current") {
          document.getElementById("currentTree").textContent = data.ascii;
        } else {
          document.getElementById("proposedTree").textContent = data.ascii;
        }
      }
    } catch (error) {
      this.printError(`Failed to load tree: ${error.message}`);
    }
  }

  async showStats() {
    try {
      const response = await fetch(`${this.apiBase}/api/project`);
      const data = await response.json();

      this.printLine("\n📊 PROJECT STATISTICS:");
      this.printLine(`  Path: ${data.path}`);
      this.printLine(`  Files: ${data.files}`);
      this.printLine(`  Size: ${this.formatBytes(data.size)}`);

      if (data.languages) {
        this.printLine("\n  Languages:");
        Object.entries(data.languages).forEach(([ext, count]) => {
          this.printLine(`    ${ext}: ${count}`);
        });
      }

      if (data.structure) {
        this.printLine("\n  Structure:");
        this.printLine(`    Directories: ${data.structure.directories}`);
        this.printLine(`    Files: ${data.structure.files}`);
        this.printLine(`    Max depth: ${data.structure.depth}`);
        this.printLine(
          `    Avg files per dir: ${data.structure.avgFilesPerDir.toFixed(1)}`
        );
      }
    } catch (error) {
      this.printError(`Failed to load stats: ${error.message}`);
    }
  }

  async listDirectory(path = ".") {
    try {
      console.log(`Listing directory: ${path}`);

      // Lade-Indikator anzeigen
      const fileList = document.getElementById("fileList");
      if (fileList) {
        fileList.innerHTML =
          '<div class="loading"><i class="fas fa-spinner fa-spin"></i> Loading...</div>';
      }

      // API-Abfrage mit korrekter URL-Encoding
      const encodedPath = encodeURIComponent(path);
      const response = await fetch(
        `${this.apiBase}/api/files/list?path=${encodedPath}`
      );

      if (!response.ok) {
        const errorText = await response.text();
        let errorData;
        try {
          errorData = JSON.parse(errorText);
        } catch {
          errorData = {
            error: `Server error ${response.status}: ${errorText.substring(
              0,
              100
            )}`,
          };
        }

        throw new Error(errorData.error || `Server error: ${response.status}`);
      }

      const data = await response.json();

      if (!data.success) {
        throw new Error(data.error || "Unknown error");
      }

      // Dateiliste anzeigen
      this.printFileList(data);

      // File Browser Tab aktualisieren
      this.updateFileBrowser(data);
    } catch (error) {
      console.error("Directory list error:", error);

      // Fehler im Terminal anzeigen
      this.printError(`Failed to list directory: ${error.message}`);

      // Fehler im File Browser anzeigen
      const fileList = document.getElementById("fileList");
      if (fileList) {
        fileList.innerHTML = `
        <div class="error-state">
          <i class="fas fa-exclamation-triangle"></i>
          <h4>Error Loading Directory</h4>
          <p>${error.message}</p>
          <button class="btn-small" id="btnRetry">Retry</button>
        </div>
      `;

        document.getElementById("btnRetry")?.addEventListener("click", () => {
          this.listDirectory(path);
        });
      }
    }
  }

  // Neue Methode: Dateiliste im Terminal anzeigen
  printFileList(data) {
    let output = `📁 ${data.path === "." ? "/" : data.path}\n`;
    output += "─".repeat(60) + "\n\n";

    if (data.items.length === 0) {
      output += "  (empty directory)\n";
    } else {
      // Gruppen: Verzeichnisse zuerst
      const directories = data.items.filter(
        (item) => item.type === "directory"
      );
      const files = data.items.filter((item) => item.type === "file");

      if (directories.length > 0) {
        output += "📂 Directories:\n";
        directories.forEach((item) => {
          const icon = item.icon || "📁";
          output += `  ${icon} ${item.name.padEnd(30)} ${this.formatBytes(
            item.size
          )}\n`;
        });
        output += "\n";
      }

      if (files.length > 0) {
        output += "📄 Files:\n";
        files.forEach((item) => {
          const icon = item.icon || "📄";
          const date = new Date(item.modified).toLocaleDateString();
          output += `  ${icon} ${item.name.padEnd(30)} ${this.formatBytes(
            item.size
          ).padStart(10)} ${date}\n`;
        });
      }
    }

    output += `\n📊 Total: ${data.stats.directories} directories, ${data.stats.files} files`;

    this.printOutput(output);
  }

  updateFileBrowser(data) {
    const fileList = document.getElementById('fileList');
    if (!fileList) return;
    
    fileList.innerHTML = '';
    
    // Update File Count
    const fileCountBadge = document.getElementById('fileCountBadge');
    if (fileCountBadge) {
        fileCountBadge.textContent = `${data.items.length} items`;
    }
    
    // Parent directory Link
    if (data.parentPath !== null) {
        this.createFileListItem({
            name: '..',
            type: 'directory',
            path: data.parentPath,
            icon: '<i class="fas fa-level-up-alt"></i>',
            isParent: true
        });
    }
    
    // Dateien und Verzeichnisse
    data.items.forEach((item) => {
        this.createFileListItem(item);
    });
    
    // Wiederherstellen der Preview-Einstellung
    const previewVisible = localStorage.getItem('filePreviewVisible') === 'true';
    const previewContainer = document.getElementById('filePreviewContainer');
    if (previewVisible && previewContainer) {
        previewContainer.classList.add('active');
    }
}

createFileListItem(item) {
    const fileList = document.getElementById('fileList');
    const fileItem = document.createElement('div');
    
    fileItem.className = 'file-item';
    fileItem.dataset.path = item.path;
    fileItem.dataset.type = item.type;
    if (item.extension) {
        fileItem.dataset.ext = item.extension;
    }
    
    const icon = item.icon || (item.type === 'directory' ? '📁' : '📄');
    const size = this.formatBytes(item.size || 0);
    const date = item.modified ? new Date(item.modified).toLocaleDateString() : '';
    
    fileItem.innerHTML = `
        <div class="file-icon">${icon}</div>
        <div class="file-name">${item.name}</div>
        <div class="file-size">${size}</div>
        <div class="file-date">${date}</div>
    `;
    
    // Klick-Event für Datei/Ordner
    fileItem.addEventListener('click', (e) => {
        if (!e.target.closest('.file-actions')) {
            if (item.type === 'directory') {
                this.listDirectory(item.path);
            } else {
                this.selectAndPreviewFile(item);
            }
        }
    });
    
    // Doppelklick für schnelle Vorschau
    fileItem.addEventListener('dblclick', (e) => {
        if (item.type === 'file') {
            this.selectAndPreviewFile(item);
            
            // Öffne Preview wenn geschlossen
            const previewContainer = document.getElementById('filePreviewContainer');
            if (!previewContainer.classList.contains('active')) {
                this.toggleFilePreview();
            }
        }
    });
    
    fileList.appendChild(fileItem);
}

// Neue Methode: Datei auswählen und vorschauen
async selectAndPreviewFile(file) {
    // Entferne vorherige Auswahl
    const previouslySelected = document.querySelector('.file-item.selected');
    if (previouslySelected) {
        previouslySelected.classList.remove('selected');
    }
    
    // Markiere aktuelles Element
    const fileItem = document.querySelector(`.file-item[data-path="${file.path}"]`);
    if (fileItem) {
        fileItem.classList.add('selected');
    }
    
    // Lade und zeige Dateivorschau
    await this.loadFilePreview(file.path);
}

// Neue Methode: Datei-Vorschau laden
async loadFilePreview(filePath) {
    const previewContent = document.getElementById('filePreviewContent');
    
    // Loading State
    previewContent.innerHTML = `
        <div class="loading">
            <i class="fas fa-spinner fa-spin"></i> Loading file...
        </div>
    `;
    
    try {
        const response = await fetch(
            `${this.apiBase}/api/files/preview?file=${encodeURIComponent(filePath)}`
        );
        
        if (!response.ok) {
            throw new Error(`Server error: ${response.status}`);
        }
        
        const data = await response.json();
        
        if (!data.exists) {
            previewContent.innerHTML = `
                <div class="error-state">
                    <i class="fas fa-exclamation-triangle"></i>
                    <h4>File not found</h4>
                    <p>${filePath}</p>
                </div>
            `;
            return;
        }
        
        // Datei-Header anzeigen
        const fileExt = filePath.split('.').pop().toLowerCase();
        const isCodeFile = ['js', 'jsx', 'ts', 'tsx', 'json', 'css', 'html', 'md'].includes(fileExt);
        
        let fileContent = data.content || '';
        
        if (isCodeFile && fileContent) {
            // Syntax Highlighting für Code-Dateien
            const highlighted = this.highlightCode(fileContent, fileExt);
            previewContent.innerHTML = `
                <div class="file-info-banner">
                    <span>${filePath}</span>
                    <span>${data.lines || 0} lines • ${this.formatBytes(data.size || 0)}</span>
                </div>
                <div class="code-preview">${highlighted}</div>
            `;
        } else if (fileContent.length > 10000) {
            // Große Dateien kürzen
            previewContent.innerHTML = `
                <div class="file-info-banner">
                    <span>${filePath}</span>
                    <span>${this.formatBytes(data.size || 0)}</span>
                </div>
                <div class="file-preview">
                    ${fileContent.substring(0, 10000)}
                    <div style="margin-top: 20px; color: var(--warning);">
                        <i class="fas fa-exclamation-triangle"></i>
                        File truncated (${Math.round(fileContent.length / 1000)}KB total)
                    </div>
                </div>
            `;
        } else {
            // Normale Text-Dateien
            previewContent.innerHTML = `
                <div class="file-info-banner">
                    <span>${filePath}</span>
                    <span>${this.formatBytes(data.size || 0)}</span>
                </div>
                <div class="file-preview">${fileContent}</div>
            `;
        }
        
    } catch (error) {
        console.error('File preview error:', error);
        previewContent.innerHTML = `
            <div class="error-state">
                <i class="fas fa-exclamation-triangle"></i>
                <h4>Error loading file</h4>
                <p>${error.message}</p>
            </div>
        `;
    }
}

// Neue Methode: Code Highlighting
highlightCode(code, language) {
    // Einfaches Syntax-Highlighting
    const lines = code.split('\n');
    let highlighted = '';
    
    lines.forEach((line, index) => {
        const lineNumber = `<span class="line-number">${index + 1}</span>`;
        let highlightedLine = this.escapeHtml(line);
        
        // JavaScript/TypeScript
        if (['js', 'jsx', 'ts', 'tsx'].includes(language)) {
            highlightedLine = highlightedLine
                .replace(/\b(const|let|var|function|return|if|else|for|while|class|import|export|from|default|async|await)\b/g, 
                    '<span class="keyword">$1</span>')
                .replace(/\b(console|log|error|warn|info)\b/g, 
                    '<span class="function">$1</span>')
                .replace(/(['"])(.*?)\1/g, 
                    '<span class="string">$1$2$1</span>')
                .replace(/\/\/.*$/g, 
                    '<span class="comment">$&</span>')
                .replace(/\/\*[\s\S]*?\*\//g, 
                    '<span class="comment">$&</span>')
                .replace(/\b(\d+)\b/g, 
                    '<span class="number">$1</span>');
        }
        // JSON
        else if (language === 'json') {
            highlightedLine = highlightedLine
                .replace(/(['"])(.*?)\1(?=\s*:)/g, 
                    '<span class="keyword">$1$2$1</span>')
                .replace(/:\s*(['"])(.*?)\1/g, 
                    ': <span class="string">$1$2$1</span>')
                .replace(/:\s*(\d+)/g, 
                    ': <span class="number">$1</span>');
        }
        // HTML
        else if (language === 'html') {
            highlightedLine = highlightedLine
                .replace(/&lt;\/?([a-zA-Z][a-zA-Z0-9]*)/g, 
                    '&lt;<span class="keyword">$1</span>')
                .replace(/(['"])(.*?)\1/g, 
                    '<span class="string">$1$2$1</span>');
        }
        
        highlighted += `<div>${lineNumber}${highlightedLine}</div>`;
    });
    
    return highlighted;
}

// Hilfsmethode: HTML escapen
escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

  // Neue Methode: Dateivorschau
  async previewFile(filePath) {
    try {
      this.printLine(`\n📄 Preview: ${filePath}`);

      const response = await fetch(
        `${this.apiBase}/api/files/preview?file=${encodeURIComponent(filePath)}`
      );

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || `Server error: ${response.status}`);
      }

      const data = await response.json();

      if (!data.exists) {
        this.printError(`File not found: ${filePath}`);
        return;
      }

      // Zeige Datei-Info
      this.printLine(
        `Size: ${this.formatBytes(data.size)} | Lines: ${data.lines || "N/A"}`
      );
      this.printLine("─".repeat(80));

      // Inhalt anzeigen (mit Syntax-Highlighting für Code-Dateien)
      const ext = filePath.split(".").pop().toLowerCase();
      const isCodeFile = [
        "js",
        "jsx",
        "ts",
        "tsx",
        "json",
        "css",
        "html",
        "md",
      ].includes(ext);

      if (isCodeFile && data.content) {
        // Syntax-Highlighting für Code
        const lines = data.content.split("\n");
        lines.slice(0, 50).forEach((line, i) => {
          this.printLine(
            `${(i + 1).toString().padStart(4)}: ${this.highlightSyntax(
              line,
              ext
            )}`
          );
        });

        if (lines.length > 50) {
          this.printLine(`... (${lines.length - 50} more lines)`);
        }
      } else if (data.content) {
        // Plain Text
        this.printLine(data.content.substring(0, 2000));
        if (data.content.length > 2000) {
          this.printLine("... (truncated)");
        }
      }
    } catch (error) {
      this.printError(`Failed to preview file: ${error.message}`);
    }
  }

  // Syntax-Highlighting Helper
  highlightSyntax(line, language) {
    // Einfaches Syntax-Highlighting
    const patterns = {
      js: {
        keywords:
          /\b(const|let|var|function|return|if|else|for|while|class|import|export|from|default)\b/g,
        strings: /(['"])(.*?)\1/g,
        comments: /(\/\/.*|\/\*[\s\S]*?\*\/)/g,
        numbers: /\b\d+\b/g,
      },
    };

    let highlighted = line;

    if (patterns[language]) {
      const langPatterns = patterns[language];

      // Kommentare
      if (langPatterns.comments) {
        highlighted = highlighted.replace(
          langPatterns.comments,
          '<span class="comment">$1</span>'
        );
      }

      // Strings
      if (langPatterns.strings) {
        highlighted = highlighted.replace(
          langPatterns.strings,
          '<span class="string">$1$2$1</span>'
        );
      }

      // Keywords
      if (langPatterns.keywords) {
        highlighted = highlighted.replace(
          langPatterns.keywords,
          '<span class="keyword">$1</span>'
        );
      }

      // Numbers
      if (langPatterns.numbers) {
        highlighted = highlighted.replace(
          langPatterns.numbers,
          '<span class="number">$1</span>'
        );
      }
    }

    return highlighted;
  }

  async showFile(filePath) {
    try {
      const response = await fetch(
        `${this.apiBase}/api/files/preview?file=${encodeURIComponent(filePath)}`
      );

      if (!response.ok) {
        throw new Error(`Server error: ${response.status}`);
      }

      const data = await response.json();

      if (!data.exists) {
        this.printError(`File not found: ${filePath}`);
        return;
      }

      // Datei im Terminal anzeigen
      this.printLine(
        `\n📄 ${filePath} (${data.lines || "?"} lines, ${this.formatBytes(
          data.size
        )}):`
      );
      this.printLine("─".repeat(80));

      if (data.truncated) {
        this.printLine("// File too large for preview (>100KB)");
      } else {
        this.printLine(data.content);
      }
    } catch (error) {
      console.error("File preview error:", error);
      this.printError(`Failed to read file: ${error.message}`);
    }
  }

  async showConfig() {
    try {
      const response = await fetch(`${this.apiBase}/api/config`);
      const data = await response.json();

      this.printLine("\n⚙️  CONFIGURATION:");

      const formatConfig = (obj, indent = 2) => {
        Object.entries(obj).forEach(([key, value]) => {
          if (typeof value === "object" && value !== null) {
            this.printLine(" ".repeat(indent) + `${key}:`);
            formatConfig(value, indent + 2);
          } else {
            this.printLine(
              " ".repeat(indent) + `${key}: ${JSON.stringify(value)}`
            );
          }
        });
      };

      formatConfig(data);
    } catch (error) {
      this.printError(`Failed to load config: ${error.message}`);
    }
  }

  handleTabComplete() {
    const input = this.elements.terminalInput.value;
    const words = input.split(" ");
    const lastWord = words[words.length - 1];

    if (lastWord.length === 0) return;

    // Kommandos vorschlagen
    const commands = [
      "analyze",
      "clean",
      "report",
      "structure",
      "tree",
      "stats",
      "help",
      "config",
      "dry-run",
      "apply",
      "backup",
      "restore",
      "ls",
      "cat",
      "clear",
      "exit",
      "quit",
    ];

    const matches = commands.filter((cmd) =>
      cmd.startsWith(lastWord.toLowerCase())
    );

    if (matches.length === 1) {
      // Auto-complete
      words[words.length - 1] = matches[0];
      this.elements.terminalInput.value = words.join(" ") + " ";
      this.clearSuggestions();
    } else if (matches.length > 1) {
      // Mehrere Möglichkeiten anzeigen
      this.showSuggestions(matches);
    }
  }

  updateSuggestions(prefix) {
    if (prefix.length < 2) return;

    // Cache verwenden oder API abfragen
    if (this.autoCompleteCache.length > 0) {
      const matches = this.autoCompleteCache.filter((cmd) =>
        cmd.toLowerCase().startsWith(prefix.toLowerCase())
      );

      if (matches.length > 0) {
        this.showSuggestions(matches.slice(0, 5));
      }
    }
  }

  showSuggestions(suggestions) {
    this.clearSuggestions();

    suggestions.forEach((suggestion) => {
      const div = document.createElement("div");
      div.className = "suggestion-item";
      div.textContent = suggestion;
      div.addEventListener("click", () => {
        this.elements.terminalInput.value = suggestion;
        this.clearSuggestions();
        this.elements.terminalInput.focus();
      });

      this.elements.suggestions.appendChild(div);
    });

    this.elements.suggestions.style.display = "block";
  }

  clearSuggestions() {
    this.elements.suggestions.innerHTML = "";
    this.elements.suggestions.style.display = "none";
  }

  navigateHistory(direction) {
    if (this.commandHistory.length === 0) return;

    this.historyIndex = Math.max(
      0,
      Math.min(this.commandHistory.length, this.historyIndex + direction)
    );

    if (
      this.historyIndex >= 0 &&
      this.historyIndex < this.commandHistory.length
    ) {
      this.elements.terminalInput.value =
        this.commandHistory[this.historyIndex];
    } else if (this.historyIndex === this.commandHistory.length) {
      this.elements.terminalInput.value = "";
    }
  }

  addRecentAction(action) {
    const recentList = this.elements.recentList;
    const item = document.createElement("div");
    item.className = "recent-item";
    item.textContent = action;
    item.title = new Date().toLocaleTimeString();

    // Auf 10 Einträge beschränken
    if (recentList.children.length >= 10) {
      recentList.removeChild(recentList.firstChild);
    }

    recentList.appendChild(item);
  }

  updateStructureTab(data) {
    // Current Tree
    if (data.currentTree) {
      document.getElementById("currentTree").textContent = data.currentTree;
    }

    // Proposed Tree
    if (data.proposedTree) {
      document.getElementById("proposedTree").textContent = data.proposedTree;
    }

    // Problems
    if (data.problems && data.problems.length > 0) {
      const problemsContainer = document.querySelector(".problems-list");
      problemsContainer.innerHTML = "";

      data.problems.forEach((problem) => {
        const div = document.createElement("div");
        div.className = `problem-item ${
          problem.severity === "HIGH" ? "severe" : ""
        }`;
        div.innerHTML = `
                    <strong>${problem.type}</strong>
                    <br>
                    <small>${problem.path}</small>
                    <br>
                    <span>${problem.files} files, ${problem.directories} dirs</span>
                `;
        problemsContainer.appendChild(div);
      });
    }
  }

  updateStats(stats) {
    if (stats.unusedFiles !== undefined) {
      this.elements.statUnusedFiles.textContent = stats.unusedFiles;
    }

    if (stats.deadExports !== undefined) {
      this.elements.statDeadExports.textContent = stats.deadExports;
    }

    if (stats.deadImports !== undefined) {
      this.elements.statDeadImports.textContent = stats.deadImports;
    }
  }

  updateStatsFromResult(result) {
    if (result.report) {
      const report = result.report;
      this.updateStats({
        unusedFiles: report.unusedFiles?.length || 0,
        deadExports: report.unusedExports?.length || 0,
        deadImports: report.unusedImports?.length || 0,
      });
    }
  }

  updateHealthScore(report) {
    const totalItems =
      (report.unusedFiles?.length || 0) +
      (report.unusedExports?.length || 0) +
      (report.unusedImports?.length || 0);

    const totalFiles = report.metadata?.analyzedFiles || 1;
    const ratio = totalItems / totalFiles;

    let score = 100;
    if (ratio > 0.2) score = 20;
    else if (ratio > 0.1) score = 40;
    else if (ratio > 0.05) score = 60;
    else if (ratio > 0.01) score = 80;

    this.elements.healthScore.textContent = `${score}%`;
    this.elements.healthScore.style.color =
      score >= 80 ? "#00ff00" : score >= 60 ? "#ffff00" : "#ff0000";
  }

  switchTab(tabName) {
    // Aktiven Tab deaktivieren
    this.elements.tabs.forEach((tab) => {
      tab.classList.remove("active");
      if (tab.dataset.tab === tabName) {
        tab.classList.add("active");
      }
    });

    // Tab-Content wechseln
    this.elements.tabContents.forEach((content) => {
      content.classList.remove("active");
      if (content.id === `tab-${tabName}`) {
        content.classList.add("active");
      }
    });

    // Bei Structure Tab, Struktur laden
    if (tabName === "structure") {
      this.showTree("current");
      this.showTree("proposed");
    }

    // Bei Files Tab, Dateien auflisten
    if (tabName === "files") {
      this.listDirectory(".");
    }

    switch (tabName) {
    case 'files':
      this.initializeFilesTab();
      break;
    case 'analysis':
      this.initializeAnalysisTab();
      break;
    case 'structure':
      this.initializeStructureTab();
      break;
    case 'logs':
      this.initializeLogsTab();
      break;
  }
  }

  // Neue Methoden für Tab-Initialisierung:
initializeFilesTab() {
  // Lade aktuelles Verzeichnis
  const currentDir = document.getElementById('currentDir')?.textContent || '.';
  if (currentDir === '/') {
    this.listDirectory('.');
  } else {
    this.listDirectory(currentDir);
  }
}

initializeAnalysisTab() {
  console.log('Initializing Analysis Tab');
  
  // ZUERST prüfen ob wir einen Report im Speicher haben
  if (this.latestAnalysisReport) {
    console.log('📊 Using cached analysis report');
    this.displayAnalysisResults(this.latestAnalysisReport);
    return;
  }
  
  // Nur dann vom Server laden
  this.loadLatestAnalysis();
  
  // Setze Event-Listener für Filter
  const filters = document.querySelectorAll('.analysis-filter');
  filters.forEach(filter => {
    filter.addEventListener('change', (e) => {
      this.filterAnalysisResults(e.target.value);
    });
  });
}

async loadLatestAnalysis() {
  try {
    console.log('📋 Loading latest analysis from:', `${this.apiBase}/api/analyze/latest`);
    
    const response = await fetch(`${this.apiBase}/api/analyze/latest`);
    
    console.log('📋 Response status:', response.status);
    
    if (response.status === 404) {
      // Zeige mehr Informationen
      console.log('📋 404 - No analysis found');
      
      // Prüfe ob es Reports gibt
      await this.checkAvailableReports();
      
      this.showNoAnalysisState();
      return;
    }
    
    if (!response.ok) {
      throw new Error(`Server error: ${response.status}`);
    }
    
    const data = await response.json();
    
    if (data.report) {
      this.displayAnalysisResults(data.report);
    } else {
      this.showNoAnalysisState();
    }
    
  } catch (error) {
    console.error('❌ Failed to load analysis:', error);
    this.showNoAnalysisState();
  }
}

// Neue Methode hinzufügen
async checkAvailableReports() {
  try {
    const response = await fetch(`${this.apiBase}/api/analyze/list`);
    if (response.ok) {
      const data = await response.json();
      console.log('📋 Available reports:', data.reports?.length || 0);
      if (data.reports && data.reports.length > 0) {
        console.log('📋 Report files:', data.reports.map(r => r.name));
      }
    }
  } catch (error) {
    console.log('📋 Could not fetch report list:', error.message);
  }
}

showNoAnalysisState() {
  const analysisResults = document.getElementById('analysisResults');
  if (!analysisResults) return;
  
  analysisResults.innerHTML = `
    <div class="empty-state">
      <i class="fas fa-microscope fa-3x"></i>
      <h4>No Analysis Results</h4>
      <p>Run an analysis to find dead code in your project</p>
      <button class="btn" id="btnStartAnalysis">
        <i class="fas fa-play"></i> RUN FIRST ANALYSIS
      </button>
    </div>
  `;
  
  document.getElementById('btnStartAnalysis')?.addEventListener('click', () => {
    this.startAnalysis();
  });
}

displayAnalysisResults(report) {
  const analysisResults = document.getElementById('analysisResults');
  if (!analysisResults) return;
  
  // Berechne Statistiken
  const totalUnused = 
    (report.unusedFiles?.length || 0) +
    (report.unusedExports?.length || 0) +
    (report.unusedImports?.length || 0) +
    (report.unusedFunctions?.length || 0) +
    (report.unusedVariables?.length || 0) +
    (report.unusedClasses?.length || 0);
  
  const healthScore = this.calculateHealthScore(report);
  
  // Erstelle Dashboard
  analysisResults.innerHTML = `
    <div class="analysis-dashboard">
      <div class="dashboard-summary">
        <div class="summary-card health">
          <h4>Health Score</h4>
          <div class="score">${healthScore}%</div>
          <div class="progress-bar">
            <div class="progress-fill" style="width: ${healthScore}%"></div>
          </div>
        </div>
        
        <div class="summary-card files">
          <h4>Unused Files</h4>
          <div class="count">${report.unusedFiles?.length || 0}</div>
          <div class="subtext">${report.metadata?.totalFiles || 0} total files</div>
        </div>
        
        <div class="summary-card exports">
          <h4>Unused Exports</h4>
          <div class="count">${report.unusedExports?.length || 0}</div>
          <div class="subtext">Dead exports</div>
        </div>
        
        <div class="summary-card imports">
          <h4>Unused Imports</h4>
          <div class="count">${report.unusedImports?.length || 0}</div>
          <div class="subtext">Dead imports</div>
        </div>
      </div>
      
      <div class="dashboard-details">
        <div class="details-section">
          <h4><i class="fas fa-file"></i> Unused Files (${report.unusedFiles?.length || 0})</h4>
          <div class="file-list" id="unusedFilesList">
            ${this.renderFileList(report.unusedFiles || [])}
          </div>
        </div>
        
        <div class="details-section">
          <h4><i class="fas fa-arrow-up"></i> Unused Exports (${report.unusedExports?.length || 0})</h4>
          <div class="export-list" id="unusedExportsList">
            ${this.renderExportList(report.unusedExports || [])}
          </div>
        </div>
        
        <div class="details-section">
          <h4><i class="fas fa-arrow-down"></i> Unused Imports (${report.unusedImports?.length || 0})</h4>
          <div class="import-list" id="unusedImportsList">
            ${this.renderImportList(report.unusedImports || [])}
          </div>
        </div>
      </div>
      
      <div class="dashboard-actions">
        <button class="btn btn-warning" id="btnDryRun">
          <i class="fas fa-vial"></i> DRY RUN CLEANUP
        </button>
        <button class="btn btn-danger" id="btnCleanNow">
          <i class="fas fa-broom"></i> CLEAN NOW
        </button>
      </div>
    </div>
  `;
  
  // Event-Listener für Aktionen
  document.getElementById('btnDryRun')?.addEventListener('click', () => {
    this.cleanCode(true);
  });
  
  document.getElementById('btnCleanNow')?.addEventListener('click', () => {
    if (confirm('⚠️ This will permanently remove dead code. Continue?')) {
      this.cleanCode(false);
    }
  });
}

// Hilfsmethoden für Analysis Display
renderFileList(files) {
  if (files.length === 0) {
    return '<div class="empty-list">No unused files found</div>';
  }
  
  return files.slice(0, 10).map(file => `
    <div class="list-item file-item">
      <i class="fas fa-file"></i>
      <span class="name">${file.path}</span>
      <span class="size">${this.formatBytes(file.size || 0)}</span>
      <span class="reason">${file.reason || 'Not referenced'}</span>
    </div>
  `).join('') + (files.length > 10 ? `<div class="more">... and ${files.length - 10} more</div>` : '');
}

renderExportList(exports) {
  if (exports.length === 0) {
    return '<div class="empty-list">No unused exports found</div>';
  }
  
  return exports.slice(0, 10).map(exp => `
    <div class="list-item export-item">
      <i class="fas fa-arrow-up"></i>
      <span class="file">${exp.file}</span>
      <span class="name">${exp.name}</span>
      <span class="type">${exp.type}</span>
    </div>
  `).join('') + (exports.length > 10 ? `<div class="more">... and ${exports.length - 10} more</div>` : '');
}

renderImportList(imports) {
  if (imports.length === 0) {
    return '<div class="empty-list">No unused imports found</div>';
  }
  
  return imports.slice(0, 10).map(imp => `
    <div class="list-item import-item">
      <i class="fas fa-arrow-down"></i>
      <span class="file">${imp.file}</span>
      <span class="imported">${imp.imported}</span>
      <span class="from">from ${imp.source}</span>
    </div>
  `).join('') + (imports.length > 10 ? `<div class="more">... and ${imports.length - 10} more</div>` : '');
}

calculateHealthScore(report) {
  const totalUnused = 
    (report.unusedFiles?.length || 0) +
    (report.unusedExports?.length || 0) +
    (report.unusedImports?.length || 0);
  
  const totalFiles = report.metadata?.totalFiles || 1;
  const ratio = totalUnused / totalFiles;
  
  if (ratio === 0) return 100;
  if (ratio < 0.01) return 95;
  if (ratio < 0.05) return 80;
  if (ratio < 0.1) return 65;
  if (ratio < 0.2) return 40;
  return 20;
}

  showProgress(title = "Processing...") {
    this.elements.progressTitle.textContent = title;
    this.elements.progressFill.style.width = "0%";
    this.elements.progressText.textContent = "0%";
    this.elements.progressLogs.innerHTML = "";
    this.elements.progressModal.classList.add("active");
  }

  hideProgress() {
    this.elements.progressModal.classList.remove("active");
  }

  cancelCurrentTask() {
    if (this.currentTask) {
      // API-Aufruf zum Abbrechen
      fetch(`${this.apiBase}/api/task/${this.currentTask.id}/cancel`, {
        method: "POST",
      }).catch(console.error);

      this.printLine("⚠️ Task cancelled by user");
      this.currentTask = null;
    }

    this.hideProgress();
  }

  async shutdownServer() {
    try {
      this.printLine("🛑 Shutting down server...");

      await fetch(`${this.apiBase}/api/shutdown`, {
        method: "POST",
      });

      // Warte kurz, dann schließe die Seite
      setTimeout(() => {
        this.printLine("✅ Server stopped. You can now close this window.");
        this.elements.btnShutdown.disabled = true;
        this.elements.btnShutdown.innerHTML =
          '<i class="fas fa-power-off"></i> SERVER STOPPED';
      }, 2000);
    } catch (error) {
      this.printError(`Failed to shutdown: ${error.message}`);
    }
  }

  startPeriodicUpdates() {
    // Status alle 10 Sekunden aktualisieren
    setInterval(async () => {
      try {
        const response = await fetch(`${this.apiBase}/api/status`);
        const data = await response.json();

        // Server Port
        if (data.port) {
          this.elements.serverPort.textContent = data.port;
        }

        // Uptime formatieren
        if (data.uptime) {
          const hours = Math.floor(data.uptime / 3600);
          const minutes = Math.floor((data.uptime % 3600) / 60);
          const seconds = Math.floor(data.uptime % 60);
          this.elements.uptime.textContent = `${hours
            .toString()
            .padStart(2, "0")}:${minutes.toString().padStart(2, "0")}:${seconds
            .toString()
            .padStart(2, "0")}`;
        }

        // Memory Usage vom Server holen
        if (data.memory) {
          const usedMB = Math.round(data.memory.heapUsed / 1024 / 1024);
          this.elements.memoryUsage.textContent = `Memory: ${usedMB} MB`;
        }

        // Server Status
        this.elements.serverStatus.textContent = `Server: localhost:${
          data.port || "?"
        }`;

        // Session Status
        this.elements.status.textContent =
          data.status === "online" ? "● CONNECTED" : "○ DISCONNECTED";
        this.elements.status.style.color =
          data.status === "online" ? "#00ff00" : "#ff0000";
      } catch (error) {
        console.error("Failed to update status:", error);
        this.elements.status.textContent = "○ ERROR";
        this.elements.status.style.color = "#ff0000";
      }
    }, 10000);
  }

  printWelcomeMessage() {
    const welcomeMessages = [
      "🚀 DeadCode Terminal v1.0 Ready",
      "📁 Project loaded successfully",
      "💡 Type 'help' for available commands",
      "🎯 Run 'analyze' to find dead code",
      "🔍 Use 'structure' to analyze repository organization",
      "🧹 'dry-run' to preview cleanup changes",
    ];

    welcomeMessages.forEach((msg, i) => {
      setTimeout(() => {
        this.printLine(msg);
      }, i * 500);
    });
  }

  printCommand(cmd) {
    const line = document.createElement("div");
    line.className = "output-line";
    line.innerHTML = `<span class="prompt">$</span> <span class="command">${this.escapeHtml(
      cmd
    )}</span>`;
    this.elements.terminalOutput.appendChild(line);
    this.scrollToBottom();
  }

  printOutput(text) {
    const lines = text.split("\n");
    lines.forEach((line) => {
      const div = document.createElement("div");
      div.className = "output-line";
      div.textContent = line;
      this.elements.terminalOutput.appendChild(div);
    });
    this.scrollToBottom();
  }

  printLine(text) {
    const div = document.createElement("div");
    div.className = "output-line";
    div.textContent = text;
    this.elements.terminalOutput.appendChild(div);
    this.scrollToBottom();
  }

  printSuccess(text) {
    const div = document.createElement("div");
    div.className = "output-line";
    div.innerHTML = `<span class="log-success">✅ ${this.escapeHtml(
      text
    )}</span>`;
    this.elements.terminalOutput.appendChild(div);
    this.scrollToBottom();
  }

  printError(text) {
    const div = document.createElement("div");
    div.className = "output-line";
    div.innerHTML = `<span class="log-error">❌ ${this.escapeHtml(
      text
    )}</span>`;
    this.elements.terminalOutput.appendChild(div);
    this.scrollToBottom();
  }

  clearTerminal() {
    this.elements.terminalOutput.innerHTML = `
            <div class="output-line welcome">
                <span class="prompt">$</span>
                <span class="command">deadcode terminal --start</span>
            </div>
        `;
    this.printLine("Terminal cleared.");
  }

  scrollToBottom() {
    this.elements.terminalOutput.scrollTop =
      this.elements.terminalOutput.scrollHeight;
  }

  escapeHtml(text) {
    const div = document.createElement("div");
    div.textContent = text;
    return div.innerHTML;
  }

  formatBytes(bytes) {
    if (bytes === 0) return "0 Bytes";
    const k = 1024;
    const sizes = ["Bytes", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
  }

  startMatrixRain() {
    const canvas = document.getElementById("matrix");
    const ctx = canvas.getContext("2d");

    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    const chars =
  "01" +
  "░▒▓█" +
  "<>{}[]()$#@!&%" +
  "λµΩπΣ∆∞";
    const fontSize = 14;
    const columns = canvas.width / fontSize;
    const drops = [];

    for (let i = 0; i < columns; i++) {
      drops[i] = Math.floor((Math.random() * canvas.height) / fontSize);
    }

    function draw() {
      ctx.fillStyle = "rgba(10, 10, 10, 0.05)";
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.fillStyle = "#00ff41";
      ctx.font = `${fontSize}px monospace`;

      for (let i = 0; i < drops.length; i++) {
        const text = chars[Math.floor(Math.random() * chars.length)];
        ctx.fillText(text, i * fontSize, drops[i] * fontSize);

        if (drops[i] * fontSize > canvas.height && Math.random() > 0.975) {
          drops[i] = 0;
        }
        drops[i]++;
      }
    }

    setInterval(draw, 50);

    window.addEventListener("resize", () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    });
  }
}

// Starte Terminal UI wenn DOM geladen ist
document.addEventListener("DOMContentLoaded", () => {
  window.terminal = new TerminalUI();
});
