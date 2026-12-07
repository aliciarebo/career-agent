import { OllamaModelProvider } from './infrastructure/providers/ollama/ollama-model.provider.js';

import { ModelProviderError } from './core/errors/model-provider.error.js';

try {
  const provider = new OllamaModelProvider({
    baseUrl: 'http://localhost:11434',
    model: 'qwen3:4b-instruct',
    timeoutMs: 120_000,
  });
  const response = await provider.generate({
    messages: [
      {
        role: 'system',
        content: 'You are a software engineering assistant. Answer concisely.',
      },
      {
        role: 'user',
        content: 'Explain what Angular is in one sentence.',
      },
    ],
    temperature: 0.7,
    maxOutputTokens: 512,
  });

  console.log('Response:', response.content);
  console.log('Provider:', response.provider);
  console.log('Model:', response.model);
  console.log('Duration (ms):', response.durationMs);
  console.log('Token usage:', response.usage);
} catch (error: unknown) {
  if (
    error instanceof ModelProviderError &&
    error.code !== 'UNEXPECTED_PROVIDER_ERROR'
  ) {
    console.error('Model error code:', error.code);
    console.error('Message:', error.message);
  } else {
    console.error('An unexpected error occurred.');
  }

  process.exitCode = 1;
}
