const path = require('path');
const { CLI } = require('../lib/cli');

// Spezialisierte CLI nur für Struktur-Optimierung
async function main() {
  const cwd = process.cwd();
  const args = process.argv.slice(2);
  
  // Wenn keine Argumente, zeige Hilfe
  if (args.length === 0) {
    console.log(`
🏗️  DeadCode Structure Optimizer
────────────────────────────────

Commands:
  analyze    Analyze repository structure
  optimize   Optimize structure (interactive)
  report     Show latest structure report

Options:
  --dry-run    Preview changes
  --yes        Skip confirmations
  --visual     Generate visual report
  --output     Custom output file

Examples:
  deadcode structure analyze
  deadcode structure optimize --dry-run
  deadcode structure optimize --yes
    `);
    process.exit(0);
  }
  
  // Simuliere CLI Argumente für die Haupt-CLI
  process.argv = ['node', 'deadcode', 'structure', ...args];
  
  const cli = new CLI();
  await cli.run();
}

if (require.main === module) {
  main().catch(error => {
    console.error('❌ Error:', error.message);
    process.exit(1);
  });
}

module.exports = { main };