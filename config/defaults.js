// defaults.js - ignorePatterns erweitert
module.exports = {
  // File extensions to analyze
  extensions: ['.js', '.jsx', '.mjs', '.cjs'],
  
  // Patterns to ignore
  ignorePatterns: [
    '**/node_modules/**',
    '**/dist/**',
    '**/build/**',
    '**/.git/**',
    '**/coverage/**',
    
    // Test files
    '**/*.test.js',
    '**/*.spec.js',
    '**/*.mock.js',
    '**/__tests__/**',
    '**/__mocks__/**',
    
    // TypeScript
    '**/*.d.ts',
    
    // Config files
    '**/.eslintrc.*',
    '**/.prettierrc.*',
    '**/*.config.*',
    '**/tsconfig.*',
    '**/jsconfig.*',
    '**/.babelrc*',
    '**/.swcrc*',
    '**/metro.config.*',
    
    // CI/CD configs
    '**/.github/**',
    '**/.gitlab-ci.yml',
    '**/Dockerfile',
    '**/docker-compose.yml',
    '**/.dockerignore',
    
    // Documentation
    '**/README.md',
    '**/CHANGELOG.md',
    '**/LICENSE',
    
    // Editor configs
    '**/.vscode/**',
    '**/.idea/**',
    '**/.editorconfig',
    
    // Environment files
    '**/.env*',
    '**/*.env*'
  ],
  
  // Maximum file size to analyze (bytes)
  maxFileSize: 10 * 1024 * 1024, // 10MB
  
  // Babel parser plugins
  parserPlugins: [
    'jsx',
    'typescript',
    'decorators-legacy',
    'classProperties',
    'dynamicImport',
    'exportDefaultFrom',
    'exportNamespaceFrom',
    'optionalChaining',
    'nullishCoalescingOperator',
    'asyncGenerators',
    'objectRestSpread',
    'classPrivateProperties',
    'classPrivateMethods'
  ],
  
  // Analysis settings
  analysis: {
    maxDepth: 20,
    followDynamicImports: false,
    followCommonJS: true,
    resolveAbsolutePaths: true,
    detectSideEffects: true,
    detectUnusedVariables: true,
    detectUnusedFunctions: true,
    detectUnusedClasses: true,
    detectUnusedImports: true,
    detectUnusedExports: true
  },
  
  // Patterns that should be treated conservatively (not marked as dead code)
  conservativePatterns: [
    /^use[A-Z]/,
    /^get[A-Z]/,
    /^set[A-Z]/,
    /^on[A-Z]/,
    /^handle[A-Z]/,
    /^render[A-Z]/,
    /Component$/,
    /Provider$/,
    /Context$/,
    /Hook$/,
    /^create[A-Z]/,
    /^make[A-Z]/,
    /^build[A-Z]/,
    /^generate[A-Z]/,
    /^init[A-Z]/,
    /^setup[A-Z]/,
    /^configure[A-Z]/
  ],
  
  // Dynamic patterns that make analysis conservative
  dynamicPatterns: [
    'eval',
    'Function',
    'require\\(',
    'import\\(',
    '\\[.*\\]\\(.*\\)',
    '\\.apply\\(',
    '\\.call\\(',
    'new Function'
  ],
  
  // Entry point detection patterns
  entryPointPatterns: [
    'index.js',
    'index.jsx',
    'main.js',
    'main.jsx',
    'app.js',
    'app.jsx',
    'src/index.js',
    'src/main.js',
    'src/app.js'
  ],
  
  // Cleanup settings
  cleanup: {
    backup: true,
    backupRetention: 5,
    removeEmptyFiles: true,
    removeEmptyDirectories: false,
    preserveFormatting: true,
    keepComments: true
  },
  
  // Debug settings
  debug: false,

  // Structure analysis settings
structure: {
  enabled: true,
  minFilesForAnalysis: 10,
  clusterDetection: {
    algorithm: 'similarity',
    minSimilarity: 0.6,
    minClusterSize: 2,
    maxClusterSize: 20
  },
  problemDetection: {
    featureSplit: {
      enabled: true,
      maxDirectories: 2,
      minFiles: 3
    },
    layerViolations: {
      enabled: true,
      layers: ['domain', 'application', 'infrastructure', 'ui']
    },
    utilitySprawl: {
      enabled: true,
      usageThreshold: 0.3 // 30%
    },
    godFolders: {
      enabled: true,
      maxFiles: 20,
      minCohesion: 0.3
    }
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
}
};