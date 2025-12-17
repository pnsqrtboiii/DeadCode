// public/terminal/ascii-art.js
class ASCIIArt {
    constructor() {
        this.animations = {
            scanning: this.createScanningAnimation(),
            processing: this.createProcessingAnimation(),
            success: this.createSuccessAnimation(),
            error: this.createErrorAnimation(),
            welcome: this.createWelcomeBanner()
        };
    }

    createWelcomeBanner() {
        return `
╔══════════════════════════════════════════════════════════╗
║                                                          ║
║   ██████╗ ███████╗ █████╗ ██████╗  ██████╗ ██████╗ ███████╗   ║
║   ██╔══██╗██╔════╝██╔══██╗██╔══██╗██╔════╝██╔═══██╗██╔════╝   ║
║   ██║  ██║█████╗  ███████║██║  ██║██║     ██║   ██║█████╗     ║
║   ██║  ██║██╔══╝  ██╔══██║██║  ██║██║     ██║   ██║██╔══╝     ║
║   ██████╔╝███████╗██║  ██║██████╔╝╚██████╗╚██████╔╝███████╗   ║
║   ╚═════╝ ╚══════╝╚═╝  ╚═╝╚═════╝  ╚═════╝ ╚═════╝ ╚══════╝   ║
║                                                          ║
║                TERMINAL INTERFACE v1.0                    ║
║                                                          ║
╚══════════════════════════════════════════════════════════╝
        `;
    }

    createScanningAnimation() {
        const frames = [
            '[          ]',
            '[=         ]',
            '[==        ]',
            '[===       ]',
            '[ ===      ]',
            '[  ===     ]',
            '[   ===    ]',
            '[    ===   ]',
            '[     ===  ]',
            '[      === ]',
            '[       ===]',
            '[        ==]',
            '[         =]',
            '[          ]',
            '[         =]',
            '[        ==]',
            '[       ===]',
            '[      === ]',
            '[     ===  ]',
            '[    ===   ]',
            '[   ===    ]',
            '[  ===     ]',
            '[ ===      ]',
            '[===       ]',
            '[==        ]',
            '[=         ]'
        ];
        
        return {
            frames,
            interval: 100,
            color: '#00ff00'
        };
    }

    createProcessingAnimation() {
        const frames = [
            '⠋',
            '⠙',
            '⠹',
            '⠸',
            '⠼',
            '⠴',
            '⠦',
            '⠧',
            '⠇',
            '⠏'
        ];
        
        return {
            frames,
            interval: 80,
            color: '#ffff00'
        };
    }

    createSuccessAnimation() {
        return {
            frames: ['✅'],
            interval: 1000,
            color: '#00ff00'
        };
    }

    createErrorAnimation() {
        return {
            frames: ['❌'],
            interval: 1000,
            color: '#ff0000'
        };
    }

    createTreeBranch(depth, isLast = false) {
        const branch = [];
        for (let i = 0; i < depth; i++) {
            if (i === depth - 1) {
                branch.push(isLast ? '└── ' : '├── ');
            } else {
                branch.push('│   ');
            }
        }
        return branch.join('');
    }

    generateFileTree(files, depth = 0) {
        let tree = '';
        const sortedFiles = [...files].sort((a, b) => {
            if (a.type === 'directory' && b.type !== 'directory') return -1;
            if (a.type !== 'directory' && b.type === 'directory') return 1;
            return a.name.localeCompare(b.name);
        });

        sortedFiles.forEach((file, index) => {
            const isLast = index === sortedFiles.length - 1;
            const branch = this.createTreeBranch(depth, isLast);
            const icon = file.type === 'directory' ? '📁' : '📄';
            
            tree += `${branch}${icon} ${file.name}\n`;
            
            if (file.type === 'directory' && file.children) {
                tree += this.generateFileTree(file.children, depth + 1);
            }
        });

        return tree;
    }

    createProgressBar(percent, width = 40) {
        const filled = Math.round((percent / 100) * width);
        const empty = width - filled;
        
        const bar = '█'.repeat(filled) + '░'.repeat(empty);
        return `[${bar}] ${percent.toFixed(1)}%`;
    }

    createHealthMeter(health) {
        const width = 20;
        const filled = Math.round((health / 100) * width);
        const bar = '█'.repeat(filled) + '░'.repeat(width - filled);
        
        let color = '#00ff00';
        if (health < 60) color = '#ffff00';
        if (health < 40) color = '#ff0000';
        
        return `<span style="color: ${color}">${bar}</span> ${health}%`;
    }

    createStatsBox(stats) {
        const boxWidth = 50;
        const topBottom = '─'.repeat(boxWidth - 2);
        
        let content = `┌${topBottom}┐\n`;
        
        // Titel
        const title = 'PROJECT STATISTICS';
        const titlePadding = Math.floor((boxWidth - 2 - title.length) / 2);
        content += `│${' '.repeat(titlePadding)}${title}${' '.repeat(titlePadding)}│\n`;
        content += `├${topBottom}┤\n`;
        
        // Stats
        const statLines = [
            `Files: ${stats.files || 0}`,
            `Size: ${this.formatBytes(stats.size || 0)}`,
            `Directories: ${stats.directories || 0}`,
            `Max Depth: ${stats.depth || 0}`,
            `Health: ${this.createHealthMeter(stats.health || 100)}`
        ];
        
        statLines.forEach(line => {
            content += `│ ${line.padEnd(boxWidth - 4)} │\n`;
        });
        
        content += `└${topBottom}┘\n`;
        
        return content;
    }

    formatBytes(bytes) {
        if (bytes === 0) return '0 Bytes';
        const k = 1024;
        const sizes = ['Bytes', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
    }

    createComparisonView(current, proposed) {
        const lines1 = current.split('\n');
        const lines2 = proposed.split('\n');
        const maxLines = Math.max(lines1.length, lines2.length);
        
        let comparison = '';
        const width = 35;
        
        comparison += 'CURRENT'.padEnd(width) + '   PROPOSED\n';
        comparison += '─'.repeat(width) + '   ' + '─'.repeat(width) + '\n';
        
        for (let i = 0; i < maxLines; i++) {
            const line1 = lines1[i] || '';
            const line2 = lines2[i] || '';
            
            let formattedLine1 = line1.padEnd(width);
            let formattedLine2 = line2;
            
            if (line1 !== line2) {
                // Mark differences
                formattedLine1 = `❌ ${formattedLine1}`;
                formattedLine2 = `✅ ${formattedLine2}`;
            }
            
            comparison += formattedLine1 + '   ' + formattedLine2 + '\n';
        }
        
        return comparison;
    }

    animate(element, animationName, duration = 3000) {
        const animation = this.animations[animationName];
        if (!animation) return;
        
        const originalContent = element.textContent;
        let frameIndex = 0;
        const startTime = Date.now();
        
        const animateFrame = () => {
            if (Date.now() - startTime > duration) {
                element.textContent = originalContent;
                return;
            }
            
            element.textContent = animation.frames[frameIndex];
            frameIndex = (frameIndex + 1) % animation.frames.length;
            
            if (animation.color) {
                element.style.color = animation.color;
            }
            
            setTimeout(animateFrame, animation.interval);
        };
        
        animateFrame();
    }
}

// Globale Instanz verfügbar machen
window.asciiArt = new ASCIIArt();