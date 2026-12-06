import { createContext, useContext, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import Select, { components, type MenuListProps } from "react-select";
import { useClientQuery, useClientsInfiniteQuery } from "@/hooks/use-clients";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { clientLabel } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ClientItem } from "@/services/client-service";

type ClientSelectProps = {
  value?: number;
  onChange: (id: number | undefined) => void;
  onBlur?: () => void;
  id: string;
  placeholder?: string;
  invalid?: boolean;
  menuPlacement?: "auto" | "top" | "bottom";
  maxMenuHeight?: number;
};

const LoadMoreContext = createContext<() => void>(() => {});

function ClientMenuList(props: MenuListProps<ClientItem, false>) {
  const loadMore = useContext(LoadMoreContext);
  return (
    <components.MenuList
      {...props}
      innerProps={{
        ...props.innerProps,
        onScroll: (event) => {
          const target = event.currentTarget;
          if (
            target.scrollHeight - target.scrollTop - target.clientHeight <
            32
          ) {
            loadMore();
          }
        },
      }}
    />
  );
}

const selectComponents = { MenuList: ClientMenuList, IndicatorSeparator: null };

export function ClientSelect({
  value,
  onChange,
  onBlur,
  id,
  placeholder = "Cari client...",
  invalid = false,
  menuPlacement = "auto",
  maxMenuHeight = 288,
}: ClientSelectProps) {
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search);
  const queryClient = useQueryClient();
  const query = useClientsInfiniteQuery(
    { q: debouncedSearch.trim() || undefined },
    100,
  );
  const clients = query.data?.pages.flatMap((page) => page.data) ?? [];
  const { data: detail } = useClientQuery(value);
  const selected =
    clients.find((client) => client.id === value) ?? detail ?? null;
  const waiting = search.trim() !== debouncedSearch.trim();
  const loadMore = () => {
    if (query.hasNextPage && !query.isFetching && !waiting)
      void query.fetchNextPage({ cancelRefetch: false });
  };

  return (
    <LoadMoreContext.Provider value={loadMore}>
      <div data-base-ui-swipe-ignore="">
        <Select<ClientItem, false>
        inputId={id}
        instanceId={id}
        aria-invalid={invalid}
        unstyled
        isSearchable
        value={selected}
        options={waiting ? [] : clients}
        inputValue={search}
        onInputChange={(input, meta) => {
          if (meta.action === "input-change") setSearch(input);
        }}
        onMenuClose={() => setSearch("")}
        onBlur={onBlur}
        onChange={(client) => {
          if (client)
            queryClient.setQueryData(["clients", "detail", client.id], client);
          onChange(client?.id);
          setSearch("");
        }}
        onMenuScrollToBottom={loadMore}
        getOptionLabel={clientLabel}
        getOptionValue={(client) => String(client.id)}
        filterOption={null}
        isLoading={query.isFetching || waiting}
        placeholder={placeholder}
        loadingMessage={() => "Mencari client..."}
        noOptionsMessage={() =>
          query.isError ? "Gagal memuat client." : "Client tidak ditemukan."
        }
        components={selectComponents}
        menuPlacement={menuPlacement}
        menuShouldScrollIntoView={false}
        maxMenuHeight={maxMenuHeight}
        classNames={{
          control: ({ isFocused }) =>
            cn(
              "h-13 min-h-13 rounded-[14px] border border-border bg-card px-4 text-base text-foreground",
              isFocused && "border-ring ring-3 ring-ring/10",
              invalid && "border-destructive ring-3 ring-destructive/15",
            ),
          valueContainer: () => "gap-1 py-0",
          placeholder: () => "text-subtle",
          input: () => "text-foreground",
          singleValue: () => "text-foreground",
          dropdownIndicator: () => "text-muted-foreground",
          loadingIndicator: () => "text-muted-foreground",
          menu: () =>
            "overflow-hidden rounded-xl bg-popover text-popover-foreground shadow-md ring-1 ring-foreground/10",
          menuList: () => "overscroll-contain p-1",
          option: ({ isFocused, isSelected }) =>
            cn(
              "cursor-pointer rounded-lg px-3 py-2 text-sm",
              isFocused && "bg-accent text-accent-foreground",
              isSelected && "font-semibold",
            ),
          noOptionsMessage: () =>
            "px-3 py-3 text-center text-sm text-muted-foreground",
          loadingMessage: () =>
            "px-3 py-3 text-center text-sm text-muted-foreground",
        }}
          styles={{
            control: (base) => ({ ...base, height: "3.25rem", minHeight: "3.25rem" }),
            menu: (base) => ({ ...base, zIndex: 40 }),
          }}
        />
      </div>
    </LoadMoreContext.Provider>
  );
}
