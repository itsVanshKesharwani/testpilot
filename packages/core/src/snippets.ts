/**
 * Generates ready-to-paste instrumentation code for the app under test.
 *
 * The code follows Flagsmith's own "Run an Experiment" docs exactly:
 * identify -> getExperimentFlag (records the exposure) -> trackEvent
 * (conversion) -> flushEvents before exit. The event name is the one from
 * the plan, so it can never drift from what the metric expects.
 */

export type SnippetLanguage = "javascript" | "react" | "python" | "nodejs" | "go";

export interface SnippetRequest {
  flagName: string;
  eventName: string;
  controlValue: string;
  variantValues: string[];
  environmentKey?: string;
}

export interface Snippet {
  language: SnippetLanguage;
  label: string;
  install: string;
  filename: string;
  code: string;
}

export const SNIPPET_LANGUAGES: { language: SnippetLanguage; label: string }[] = [
  { language: "javascript", label: "JavaScript" },
  { language: "react", label: "React" },
  { language: "python", label: "Python" },
  { language: "nodejs", label: "Node.js" },
  { language: "go", label: "Go" },
];

export function generateSnippet(language: SnippetLanguage, req: SnippetRequest): Snippet {
  const env = req.environmentKey || "YOUR_ENVIRONMENT_KEY";
  const values = [req.controlValue, ...req.variantValues];
  const valuesComment = `// variation values: ${values.join(", ")}`;

  switch (language) {
    case "javascript":
      return {
        language,
        label: "JavaScript",
        install: "npm install @flagsmith/flagsmith@^12.4.0",
        filename: "app.js",
        code: `import flagsmith from '@flagsmith/flagsmith';
${valuesComment}

await flagsmith.init({
    environmentID: '${env}',
    enableEvents: true,
    // Self-hosted only:
    // api: 'https://flagsmith.example.com/api/v1/',
    // eventProcessorConfig: { eventsApiUrl: 'https://events.flagsmith.example.com/' },
});
await flagsmith.identify('user_42'); // same id for flags AND events

// 1. Record the exposure where the user sees the change
const flag = flagsmith.getExperimentFlag('${req.flagName}');
const shown = flag.value; // '${req.controlValue}' or a variation

// 2. Record the conversion where success happens
flagsmith.trackEvent('${req.eventName}', { value: 1 });

// 3. Flush before the page unloads / the script exits
await flagsmith.flushEvents();`,
      };

    case "react":
      return {
        language,
        label: "React",
        install: "npm install @flagsmith/flagsmith@^12.4.0",
        filename: "App.jsx",
        code: `import flagsmith from '@flagsmith/flagsmith';
import { FlagsmithProvider, useExperiment, useFlagsmith } from '@flagsmith/flagsmith/react';
${valuesComment}

export function App({ children }) {
    return (
        <FlagsmithProvider
            flagsmith={flagsmith}
            options={{
                environmentID: '${env}',
                identity: 'user_42',
                enableEvents: true,
            }}
        >
            {children}
        </FlagsmithProvider>
    );
}

function CheckoutButton() {
    const flagsmith = useFlagsmith();
    // useExperiment records the exposure when this component renders
    const flag = useExperiment('${req.flagName}');

    return (
        <button onClick={() => flagsmith.trackEvent('${req.eventName}', { value: 1 })}>
            {flag?.value === '${req.controlValue}' ? 'Checkout' : 'Buy now'}
        </button>
    );
}`,
      };

    case "python":
      return {
        language,
        label: "Python",
        install: 'pip install "flagsmith>=6.3.0"',
        filename: "app.py",
        code: `from flagsmith import EventProcessorConfig, Flagsmith

# max_buffer_items=1 sends each event immediately - ideal for scripts
flagsmith = Flagsmith(
    environment_key="${env}",
    enable_events=True,
    event_processor_config=EventProcessorConfig(max_buffer_items=1),
    # Self-hosted only:
    # api_url="https://flagsmith.example.com/api/v1/",
    # event_processor_config=EventProcessorConfig(
    #     events_api_url="https://events.flagsmith.example.com/",
    #     max_buffer_items=1,
    # ),
)

identifier = "user_42"

# 1. Exposure: evaluated and recorded in one call
flag = flagsmith.get_experiment_flag("${req.flagName}", identifier=identifier)
shown = flag.value  # '${req.controlValue}' or a variation

# 2. Conversion: the event name must match the metric exactly
flagsmith.track_event("${req.eventName}", identifier=identifier, value=1)`,
      };

    case "nodejs":
      return {
        language,
        label: "Node.js",
        install: "npm install @flagsmith/nodejs@^9.1.0",
        filename: "server.mjs",
        code: `import { Flagsmith } from '@flagsmith/nodejs';
${valuesComment}

const flagsmith = new Flagsmith({
    environmentKey: '${env}',
    enableEvents: true,
    // Self-hosted only:
    // apiUrl: 'https://flagsmith.example.com/api/v1/',
    // eventProcessorConfig: { eventsApiUrl: 'https://events.flagsmith.example.com/' },
});

const identifier = 'user_42';

// 1. Exposure
const flag = await flagsmith.getExperimentFlag('${req.flagName}', identifier);
const shown = flag.value; // '${req.controlValue}' or a variation

// 2. Conversion
flagsmith.trackEvent('${req.eventName}', { identifier, value: 1 });

// 3. Flush before exit
await flagsmith.close();`,
      };

    case "go":
      return {
        language,
        label: "Go",
        install: "go get github.com/Flagsmith/flagsmith-go-client/v5@v5.3.0",
        filename: "main.go",
        code: `package main

import (
    "context"
    "log"
    "time"

    flagsmith "github.com/Flagsmith/flagsmith-go-client/v5"
)

func main() {
    eventsCtx, stopEvents := context.WithCancel(context.Background())
    defer stopEvents()

    client := flagsmith.NewClient("${env}",
        flagsmith.WithEvents(eventsCtx),
        // Self-hosted only:
        // flagsmith.WithBaseURL("https://flagsmith.example.com/api/v1/"),
        // flagsmith.WithEventsBaseURL("https://events.flagsmith.example.com/"),
    )

    ctx := context.Background()
    ec := flagsmith.NewEvaluationContext("user_42", nil)

    // 1. Exposure
    flag, err := client.GetExperimentFlag(ctx, "${req.flagName}", ec)
    if err != nil {
        log.Print(err)
    }
    _ = flag.Value // '${req.controlValue}' or a variation

    // 2. Conversion
    if err := client.TrackEvent("${req.eventName}", &flagsmith.EventOptions{
        Identifier: "user_42",
        Value:      1,
    }); err != nil {
        log.Print(err)
    }

    // 3. Flush before exit
    flushCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
    defer cancel()
    if err := client.FlushEvents(flushCtx); err != nil {
        log.Print(err)
    }
}`,
      };
  }
}

export function generateAllSnippets(req: SnippetRequest): Snippet[] {
  return SNIPPET_LANGUAGES.map(({ language }) => generateSnippet(language, req));
}
