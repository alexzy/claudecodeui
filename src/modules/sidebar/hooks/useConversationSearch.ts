import { useCallback, useEffect, useRef, useState } from 'react';

import { api } from '@/shared/api';
import type { ConversationProjectResult, ConversationSearchResults, SearchProgress, SessionTitleSearchResult } from '@/shared/types';

/** The server refuses to look for less. */
const MIN_QUERY_LENGTH = 2;

/**
 * Streams the sessions whose title or messages match, as the server finds them.
 *
 * Used by useSidebarController for the search across projects and by
 * SidebarProjectChats for the one inside a project. An empty query is no search;
 * callers debounce what they pass.
 */
export function useConversationSearch(query: string, projectId?: string) {
  const [conversationResults, setConversationResults] = useState<ConversationSearchResults | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [searchProgress, setSearchProgress] = useState<SearchProgress | null>(null);
  // The open stream, so a cleared search can stop it from outside the effect.
  const eventSourceRef = useRef<EventSource | null>(null);

  const clearConversationResults = useCallback(() => {
    eventSourceRef.current?.close();
    eventSourceRef.current = null;
    setIsSearching(false);
    setSearchProgress(null);
    setConversationResults(null);
  }, []);

  useEffect(() => {
    clearConversationResults();
    if (query.length < MIN_QUERY_LENGTH) return;

    setIsSearching(true);
    const source = new EventSource(api.searchConversationsUrl(query, projectId));
    eventSourceRef.current = source;

    const results: ConversationProjectResult[] = [];
    let titleResults: SessionTitleSearchResult[] = [];
    let totalMatches = 0;

    const publish = () => setConversationResults({
      results: [...results], titleResults: [...titleResults], totalMatches, query,
    });

    /** Ignores frames of a stream that has been replaced, and malformed ones. */
    const listen = <TData>(event: string, handle: (data: TData) => void) => {
      source.addEventListener(event, (message) => {
        if (eventSourceRef.current !== source) return;
        try {
          handle(JSON.parse((message as MessageEvent<string>).data) as TData);
        } catch {
          // Ignore malformed SSE data
        }
      });
    };

    listen<{ titleResults: SessionTitleSearchResult[] }>('title-results', (data) => {
      titleResults = Array.isArray(data.titleResults) ? data.titleResults : [];
      publish();
    });
    listen<{ projectResult: ConversationProjectResult; totalMatches: number } & SearchProgress>('result', (data) => {
      results.push(data.projectResult);
      totalMatches = data.totalMatches;
      publish();
      setSearchProgress({ scannedProjects: data.scannedProjects, totalProjects: data.totalProjects });
    });
    listen<{ totalMatches: number } & SearchProgress>('progress', (data) => {
      totalMatches = data.totalMatches;
      setSearchProgress({ scannedProjects: data.scannedProjects, totalProjects: data.totalProjects });
    });

    // A failed stream ends like a finished one: what was found so far stays.
    const finish = () => {
      if (eventSourceRef.current !== source) return;
      source.close();
      eventSourceRef.current = null;
      setIsSearching(false);
      setSearchProgress(null);
      publish();
    };
    source.addEventListener('done', finish);
    source.addEventListener('error', finish);

    return () => {
      source.close();
      if (eventSourceRef.current === source) eventSourceRef.current = null;
    };
  }, [clearConversationResults, projectId, query]);

  return { conversationResults, isSearching, searchProgress, clearConversationResults };
}
