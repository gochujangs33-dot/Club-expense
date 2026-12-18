// 공유 지역 설정이 없는 기존 지역의 초기값. 이후 지역 추가·변경은 regionCatalog에서 관리한다.
(function (release) {
    if (typeof module === 'object') module.exports = release;
    else window.ClubRelease = Object.freeze(release);
})({
    areas: {dongtan: '동탄'},
    developerAreas: {naju: '나주', yeouido: '여의도'},
    colors: {dongtan:'#6458E7',naju:'#10A997',yeouido:'#E79B28'},
    national: false
});
