// 공개 범위는 규칙 생성기·Hosting 빌드·화면이 동일한 값을 사용한다.
// 기본 배포에는 총회장 페이지와 미개방 지역의 DB 경로를 포함하지 않는다.
(function (release) {
    if (typeof module === 'object') module.exports = release;
    else window.ClubRelease = Object.freeze(release);
})({
    areas: {dongtan: '동탄'},
    national: false
});
