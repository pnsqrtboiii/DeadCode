// Erstelle eine neue Datei: lib/debug-reporter.js
const path = require('path');
const fs = require('fs').promises;

class DebugReporter {
    constructor(cwd) {
        this.cwd = cwd;
        this.reportsDir = path.join(cwd, '.deadcode', 'reports');
    }
    
    async getLatestReport() {
        console.log('🔍 getLatestReport called');
        console.log('🔍 cwd:', this.cwd);
        console.log('🔍 reportsDir:', this.reportsDir);
        
        try {
            // Check if directory exists
            await fs.access(this.reportsDir);
            console.log('🔍 Directory exists');
            
            // List all files
            const files = await fs.readdir(this.reportsDir);
            console.log('🔍 Files:', files);
            
            // Look for latest.json first
            const latestPath = path.join(this.reportsDir, 'latest.json');
            try {
                await fs.access(latestPath);
                console.log('🔍 Found latest.json');
                return latestPath;
            } catch {
                console.log('🔍 No latest.json, looking for other reports');
            }
            
            // Find report files
            const reportFiles = files
                .filter(f => f.endsWith('.json') && f.startsWith('report-'))
                .sort()
                .reverse();
            
            console.log('🔍 Report files:', reportFiles);
            
            if (reportFiles.length > 0) {
                const latest = path.join(this.reportsDir, reportFiles[0]);
                console.log('🔍 Returning:', latest);
                return latest;
            }
            
            console.log('🔍 No report files found');
            return null;
            
        } catch (error) {
            console.error('🔍 Error accessing reports directory:', error.message);
            return null;
        }
    }
    
    async loadReport(reportPath) {
        console.log('📖 loadReport called for:', reportPath);
        
        try {
            const content = await fs.readFile(reportPath, 'utf-8');
            console.log('📖 File read successfully, length:', content.length);
            
            const report = JSON.parse(content);
            console.log('📖 JSON parsed successfully');
            console.log('📖 Report metadata:', report.metadata);
            
            return report;
        } catch (error) {
            console.error('📖 Error loading report:', error);
            throw error;
        }
    }
    
    async saveReport(report, filename) {
        console.log('💾 saveReport called, filename:', filename);
        
        try {
            // Ensure directory exists
            await fs.mkdir(this.reportsDir, { recursive: true });
            console.log('💾 Directory ensured');
            
            const filePath = path.join(this.reportsDir, filename);
            console.log('💾 Writing to:', filePath);
            
            // Write the report
            await fs.writeFile(filePath, JSON.stringify(report, null, 2), 'utf-8');
            console.log('💾 Report saved successfully');
            
            // Also create/update latest.json
            const latestPath = path.join(this.reportsDir, 'latest.json');
            await fs.writeFile(latestPath, JSON.stringify(report, null, 2), 'utf-8');
            console.log('💾 latest.json updated');
            
            return filePath;
        } catch (error) {
            console.error('💾 Error saving report:', error);
            throw error;
        }
    }
}

module.exports = { DebugReporter };