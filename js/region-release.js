// 공개 범위는 규칙 생성기·Hosting 빌드·화면이 동일한 값을 사용한다.
// areas만 가입·정산에 사용한다. developerAreas는 개발자 전용 조회 범위다.
(function (release) {
    if (typeof module === 'object') module.exports = release;
    else window.ClubRelease = Object.freeze(release);
})({
    areas: {dongtan: '동탄'},
    developerAreas: {naju: '나주', yeouido: '여의도'},
    national: false
});
