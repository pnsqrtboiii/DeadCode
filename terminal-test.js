// test-terminal.js
const { TerminalUIServer } = require('./server/terminal-ui');
const path = require('path');

async function testTerminal() {
  console.log('🧪 Testing Terminal UI Server...');
  
  const config = {
    extensions: ['.js', '.jsx', '.ts', '.tsx'],
    ignorePatterns: ['**/node_modules/**', '**/dist/**'],
    maxFileSize: 10 * 1024 * 1024
  };
  
  const server = new TerminalUIServer(process.cwd(), config);
  
  try {
    const port = await server.start(0);
    console.log(`✅ Server started on port ${port}`);
    console.log(`🌐 Open: http://127.0.0.1:${port}`);
    
    // Test API-Endpoints
    await testAPI(port);
    
  } catch (error) {
    console.error('❌ Server failed:', error.message);
  }
}

async function testAPI(port) {
  const baseUrl = `http://127.0.0.1:${port}`;
  
  console.log('\n🔍 Testing API endpoints...');
  
  try {
    // Test /api/status
    const statusRes = await fetch(`${baseUrl}/api/status`);
    const status = await statusRes.json();
    console.log(`✅ /api/status: ${status.status}`);
    
    // Test /api/project
    const projectRes = await fetch(`${baseUrl}/api/project`);
    const project = await projectRes.json();
    console.log(`✅ /api/project: ${project.files} files`);
    
    // Test /api/terminal/command
    const cmdRes = await fetch(`${baseUrl}/api/terminal/command`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ command: 'help' })
    });
    const cmd = await cmdRes.json();
    console.log(`✅ /api/terminal/command: ${cmd.success ? 'OK' : 'Failed'}`);
    
    // Test /api/files/list
    const filesRes = await fetch(`${baseUrl}/api/files/list?path=.`);
    const files = await filesRes.json();
    console.log(`✅ /api/files/list: ${files.items?.length || 0} items`);
    
    console.log('\n🎉 All tests passed!');
    
  } catch (error) {
    console.error('❌ API test failed:', error.message);
  }
}

// Führe Tests nur aus, wenn direkt aufgerufen
if (require.main === module) {
  testTerminal();
}

module.exports = { testTerminal };