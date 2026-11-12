import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['server/**/*.integration.test.ts'],
    // 集成测试共享同一个隔离数据库：串行执行测试文件，
    // 避免跨文件并发写入导致全局不变量（如“最后一名启用管理员”）互相污染。
    pool: 'forks',
    poolOptions: {
      forks: {
        singleFork: true,
      },
    },
  },
})
