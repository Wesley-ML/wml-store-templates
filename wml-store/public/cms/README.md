# CMS do app mobile

`sections.json` é o catálogo local de seções que o app sabe renderizar. Ele serve como contrato/documentação para o conteúdo da home: banner, prateleiras, categorias e texto.

O app lê o conteúdo publicado do projeto definido por `EXPO_PUBLIC_VTEX_CMS_PROJECT_ID` no VTEX Headless CMS. Portanto, editar este arquivo local não publica nem altera o CMS; ele serve como contrato das seções que o app sabe renderizar.

## Localizador de lojas no app

Para cadastrar as lojas exibidas no card `Nossas lojas` da tela de conta:

1. Crie uma Landing Page no projeto do app com o ID `find-a-store` (ou informe outro ID em `EXPO_PUBLIC_STORES_CMS_PAGE_ID`).
2. Adicione a seção `FindaStore` nessa página.
3. Preencha cada item de `Lojas`, incluindo nome, endereço, telefone, WhatsApp, horário e, quando possível, latitude e longitude.
4. Publique a página. Ao tocar em `Nossas lojas`, o aplicativo busca essa página e mostra filtros por estado/cidade, busca, marcas, distância, mapa, contatos e rota.

A seção usa o mesmo contrato de dados do app web `find-a-store`. Se a página ainda não existir, o app mantém temporariamente a leitura legada do registro `OS` para evitar uma tela vazia durante a publicação do CMS.

## Tema individual por página

Cada tipo de página (`home`, `categories`, `landingPage` e `search`) expõe o grupo
`Tema` no Headless CMS. A configuração é lida de `tema.pageTheme.theme` (com
fallback para `settings.pageTheme.theme`) e aceita:

- `default`: mantém o visual atual;
- `black`: paleta preta para campanhas como Black Friday;
- `terracotta` e `rose`: paletas de campanha alternativas.
- `custom`: permite escolher as cores da página nos campos de `customColors`.

No modo `custom`, o CMS exibe um seletor de cor para fundo, superfícies/cartões,
texto principal, texto secundário, destaque/botões, texto sobre o destaque e
bordas. As cores são informadas em hexadecimal (`#RGB`, `#RGBA`, `#RRGGBB` ou
`#RRGGBBAA`). Exemplo:

```json
{
  "tema": {
    "pageTheme": {
      "theme": "custom",
      "customColors": {
        "background": "#120E1A",
        "surface": "#241C32",
        "text": "#FFFFFF",
        "textSecondary": "#D4C9E8",
        "primary": "#C084FC",
        "onPrimary": "#180D24",
        "border": "#70449B"
      }
    }
  }
}
```

Campos personalizados não preenchidos usam uma paleta segura baseada na cor de
fundo. Valores inválidos são descartados e não alteram o tema padrão.

O tema é aplicado somente à página que o CMS configurou. Um documento sem tema
ou com valor inválido continua usando `default`, sem alterar as demais telas.

## Aparência do header na Home

No tipo `Home`, o grupo `Cabeçalho` permite escolher como o header fica depois
que a página começa a rolar. A configuração é lida de
`cabeçalho.homeHeader.visualStyle`, com fallback para
`settings.homeHeader.visualStyle` ou `tema.homeHeader.visualStyle`:

- `standard` (`Padrão branco`): mantém o fundo branco atual;
- `glass` (`Vidro com blur`): usa branco translúcido com desfoque de 10 px.

A escolha vale somente para a Home. Sobre o banner, no topo da página, o header
continua transparente como antes. Se a configuração estiver ausente ou inválida,
o app usa `Padrão branco`.

## Termos em alta na busca

No tipo de página `Busca`, configure o campo `Termos em alta` para controlar os
chips exibidos no início da tela de busca. Informe todos os termos em um único
campo, separados por vírgulas; a ordem cadastrada é preservada. Por exemplo:

```json
{
  "popularSearchTerms": {
    "terms": "biquíni, calcinha, legging"
  }
}
```

O campo começa com os termos `biquíni`, `calcinha` e `legging`; você pode editar
a lista diretamente no Headless CMS. O app separa os termos por vírgula, remove
espaços excedentes e ignora entradas vazias ou repetidas. Como o documento
`buscar` já existe e os termos atuais estão em itens separados, após publicar o
novo schema converta a lista uma vez para uma linha com vírgulas e publique o
documento. O app também continua lendo a lista antiga durante a transição e
mantém os três termos iniciais como fallback se o CMS não tiver termos.

## Fundo das telas de categorias

Adicione a seção `CategoryBackground` ao documento `categories`. As páginas de
categoria com prefixo `categ-` herdam essa configuração automaticamente; uma
seção `CategoryBackground` na própria página pode substituir os valores herdados.
Sem imagem ativa, a tela mantém as três cores de fallback:

```json
{
  "enabled": true,
  "backgroundImage": "https://.../categorias.jpg",
  "overlayMode": "gradient",
  "surfaceColorStart": "#E9E0D7",
  "surfaceColorMiddle": "#F4ECE4",
  "surfaceColorEnd": "#D9C9BA",
  "overlayColor": "#FFFFFF",
  "overlayOpacity": 0.72,
  "blurIntensity": 60
}
```

As três `surfaceColor*` continuam sendo o fallback da tela. Quando `enabled` é
`true` e `backgroundImage` está preenchida, a imagem ocupa a tela inteira e os
blocos continuam com largura total. `overlayMode` escolhe o efeito sobre a
imagem: `gradient` aplica o gradiente horizontal estilo PDP (transparente,
preto a 40% e preto a 70%); `blur` aplica blur translúcido na tela inteira e usa
`overlayColor`, `overlayOpacity` e `blurIntensity`. Defina `enabled: false` para
voltar às cores de fallback, mesmo mantendo a imagem publicada no documento. No
layout `imageBackground`, as categorias mantêm o efeito de vidro mesmo sem uma
imagem; nesse caso, configure `surfaceColorStart`, `surfaceColorMiddle` e
`surfaceColorEnd` para definir as cores que aparecem desfocadas por trás delas.

## Carrossel de produtos por coleção e cor na Home

Adicione a seção `ProductCollectionCarousel` ao documento `home` para exibir os produtos informados no carrossel principal. Ao trocar o produto principal, o app consulta a mesma coleção e a mesma cor exata para montar o carrossel de miniaturas abaixo:

```json
{
  "enabled": true,
  "title": "Produtos em destaque",
  "showTitle": true,
  "backgroundColor": "#F5F1EB",
  "maxItems": 6,
  "products": [
    { "productId": "7474" },
    { "productId": "7445" }
  ]
}
```

Use `enabled: false` para ocultar a seção sem removê-la do documento. Informe o `productId` VTEX, não o SKU. Se não houver outro produto com coleção e cor exatamente iguais, o app mantém apenas o produto principal nas miniaturas.

`backgroundColor` preenche todo o bloco do componente e aceita cores em hexadecimal, `rgb(...)` ou `rgba(...)`. O texto exibido entre o produto principal e as miniaturas usa o nome da coleção retornado pelo catálogo; se o produto não tiver coleção, o nome do produto é usado como fallback.

## Carrossel de vídeos Widde na Home

Adicione a seção `WiddeHomeVideoCarousel` ao documento `home` para exibir os vídeos dos produtos escolhidos manualmente. A ordem dos itens no CMS é preservada e produtos sem vídeo válido são ignorados:

```json
{
  "enabled": true,
  "title": "Vídeos dos produtos",
  "showTitle": true,
  "maxItems": 8,
  "products": [
    { "productId": "7474" },
    { "productId": "7445" },
    { "productId": "7441" }
  ]
}
```

Use `enabled: false` para ocultar a seção sem removê-la do documento. Informe o `productId` VTEX, não o SKU.

## Botão individual dos banners

Dentro de cada item de `images` da seção `MultipleImageBanner`, use `button` para exibir um botão independente naquele banner. O botão usa o mesmo destino configurado em `action`:

```json
{
  "imageUrl": "https://...",
  "action": {
    "type": "link",
    "value": "/minha-landing-page"
  },
  "button": {
    "enabled": true,
    "label": "Comprar agora",
    "backgroundColor": "rgba(0, 0, 0, 0.72)",
    "textColor": "#FFFFFF",
    "borderColor": "#FFFFFF",
    "blurRadius": 8,
    "borderWidth": 0,
    "fontSize": 14,
    "width": 0,
    "height": 0,
    "padding": {
      "horizontal": 24,
      "vertical": 10
    },
    "position": {
      "top": "70%",
      "left": "50%"
    }
  }
}
```

As cores do botão aceitam `#RGB`, `#RGBA`, `#RRGGBB`, `#RRGGBBAA`, `rgb(...)` e `rgba(...)`. Por exemplo, `rgba(0, 0, 0, 0.72)` aplica 72% de opacidade. Em hexadecimal com transparência, o último par representa o alpha em hexadecimal: `#00000072` equivale a aproximadamente 45% de opacidade.

`blurRadius` define o desfoque do fundo em pixels; use `0` para desativar e `8` para um efeito semelhante a `blur(8px)`. No Android e no iOS, o app usa o `BlurView` nativo. Na web, o mesmo campo gera o efeito equivalente com `backdrop-filter` e `-webkit-backdrop-filter`. Em dispositivos Android antigos, o efeito pode cair para uma camada translúcida por limitação de desempenho.

`width` e `height` iguais a `0` deixam o tamanho automático. `position.top` aceita valores de `0%` a `100%` e define a distância até a parte superior do botão. `position.left` usa o centro horizontal do botão como referência; portanto, use `left: "50%"` para centralizá-lo. Por exemplo, `top: "56%"` e `left: "50%"`. Os valores são compartilhados entre os dispositivos, sem uma configuração mobile separada. Se `enabled` for `false`, o botão não aparece nesse banner.

## Altura do Slider Hero na Home

Na seção `MultipleImageBanner`, o campo `Preencher tela toda` controla o modo
`Slider Hero` da Home. Ele vem ativado para manter o comportamento atual. Desative
o campo para o carrossel usar a proporção original de cada imagem, reduzindo a
altura do banner e deixando as seções abaixo, como as categorias, mais visíveis.
Nos outros modos de banner, essa configuração não altera o layout.

Para definir uma altura fixa relativa à tela, marque `Usar altura personalizada`
e informe um percentual como `80%` em `Altura personalizada (% da tela)`. Esse
valor prevalece sobre `Preencher tela toda` enquanto a altura personalizada
estiver ativa. A imagem cobre a área configurada e pode ser cortada para
preenchê-la. Desmarque ambos os campos para usar a proporção original da imagem.

## Configuração da BottomTab

O tipo singleton `appSettings` representa as configurações globais do aplicativo. Crie o documento `bottom-bar-settings` e adicione a seção `BottomTabSettings` com os valores de cor e as configurações de cada item:

```json
{
  "visualStyle": "standard",
  "backgroundColor": "#7D7D7D",
  "backgroundOpacity": 0.78,
  "borderColor": "#FFFFFF",
  "borderWidth": 0,
  "activeBackgroundColor": "#FFFFFF",
  "activeBackgroundOpacity": 0.16,
  "activeIconColor": "#FFFFFF",
  "inactiveIconColor": "#D9D9D9",
  "activeTextColor": "#FFFFFF",
  "inactiveTextColor": "#D9D9D9",
  "badgeBackgroundColor": "#FFFFFF",
  "badgeTextColor": "#0A0A0A",
  "home": {
    "enabled": true,
    "order": 1,
    "label": "Home"
  },
  "categories": {
    "enabled": true,
    "order": 2,
    "label": "Categorias"
  },
  "favorites": {
    "enabled": true,
    "order": 3,
    "label": "Favoritos"
  },
  "cart": {
    "enabled": true,
    "order": 4,
    "label": "Sacola"
  },
  "account": {
    "enabled": true,
    "order": 5,
    "label": "Conta"
  }
}
```

`borderWidth` aceita valores de 0 a 8. O valor `0` mantém a aparência atual sem borda; para exibir uma borda, informe a cor em `borderColor` e uma espessura maior que zero.

No documento `bottom-bar-settings`, abra a seção `BottomTabSettings` e escolha
`Padrão` ou `Vidro com blur` no campo `Estilo visual da barra`. A barra tem 6 px
a mais de altura nos dois estilos. `standard` mantém o estilo configurável atual.
`glass` usa o mesmo tratamento do header, com fundo branco translúcido a 50%,
blur de 10 px e borda branca de 1 px. Em dispositivos sem suporte ao blur nativo, o fundo continua
translúcido. No modo `glass`, as cores brancas
padrão dos ícones e textos passam automaticamente para tons escuros para manter
o contraste. Cores personalizadas diferentes de branco continuam sendo
respeitadas. `backgroundColor` e `backgroundOpacity` continuam controlando o
fundo no modo `standard`.

Cada item da BottomTab possui três campos juntos: `enabled` controla a exibição, `order` define a posição e `label` define o nome mostrado. As posições devem ser números de 1 a 5; use cada número uma única vez para evitar empate. Por exemplo, para colocar Favoritos primeiro, use `favorites.order: 1` e mova o Home para outra posição.

Use `enabled: false` para ocultar um item temporariamente; o app mantém a rota disponível mesmo quando o item está oculto.

O app ainda aceita os campos antigos (`homeLabel`, `homeOrder`, `homeEnabled` etc.) como fallback, para que documentos publicados anteriormente continuem funcionando durante a migração.

Durante o teste, a mesma seção também pode ser adicionada ao documento `home`; o aplicativo usa essa configuração como fallback enquanto o documento global ainda não estiver publicado. Publique o documento e reabra/recarregue o aplicativo para buscar os valores atualizados.
